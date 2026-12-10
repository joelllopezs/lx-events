import "server-only";
import { desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Table } from "./export";
import { MOVEMENT_LABELS, paymentLabel, saleCode } from "./labels";
import { auditWhere } from "./audit-filters";
import { AUDIT_ACTIONS, describeAudit } from "./audit-labels";
import { bonusWhere, movementsWhere, productsWhere, salesWhere, stockWhere } from "./report-filters";
import { round } from "./num";
import type { CashSummary } from "./cash";
import type { Permission } from "./permissions";
import type { SessionUser } from "./session";

/** Limite de segurança por arquivo exportado. */
export const MAX_ROWS = 50_000;

type Q = (key: string) => string | undefined;

export type ReportDef = {
  label: string;
  /** "admin" = só administrador (relatórios sensíveis, como a auditoria) */
  perm: Permission | "admin";
  build: (user: SessionUser, q: Q) => Promise<Table>;
};

const n = (v: string | number | null | undefined) => Number(v ?? 0);

export const REPORTS: Record<string, ReportDef> = {
  /* ---------- Vendas (uma linha por venda) ---------- */
  vendas: {
    label: "Vendas",
    perm: "vendas",
    async build(user, q) {
      const S = schema.sales, I = schema.saleItems, P = schema.products;
      const where = salesWhere(user, { q: q("q"), de: q("de"), ate: q("ate"), status: q("status") });
      const sales = await db
        .select({ s: S, user: schema.users.name })
        .from(S)
        .leftJoin(schema.users, eq(S.createdBy, schema.users.id))
        .where(where)
        .orderBy(desc(S.createdAt))
        .limit(MAX_ROWS);
      // Subconsulta (e não lista de ids) para não estourar o limite de parâmetros do Postgres
      const items = sales.length
        ? await db
            .select({ i: I, name: P.name })
            .from(I)
            .innerJoin(P, eq(I.productId, P.id))
            .where(inArray(I.saleId, db.select({ id: S.id }).from(S).where(where)))
        : [];
      const bySale = new Map<string, typeof items>();
      for (const x of items) bySale.set(x.i.saleId, [...(bySale.get(x.i.saleId) ?? []), x]);

      return {
        name: "Vendas",
        columns: [
          { h: "Código", w: 11 }, { h: "Data e hora", t: "date" }, { h: "Situação", w: 12 },
          { h: "Pagamento", w: 22 }, { h: "Produtos", w: 50 }, { h: "Qtd. itens", t: "qty" },
          { h: "Subtotal", t: "money" }, { h: "Desconto", t: "money" }, { h: "Taxa de serviço", t: "money" }, { h: "Total", t: "money" },
          { h: "Recebido", t: "money" }, { h: "Troco", t: "money" }, { h: "Responsável" },
          { h: "Cancelada em", t: "date" }, { h: "Motivo do cancelamento", w: 30 },
        ],
        rows: sales.map(({ s, user: u }) => {
          const its = bySale.get(s.id) ?? [];
          return [
            saleCode(s.saleNumber), s.createdAt, s.status === "CANCELED" ? "Cancelada" : "Concluída",
            paymentLabel(s.paymentMethod, its.map((x) => x.i)),
            its.map(({ i, name }) => `${n(i.quantity)}× ${name}${i.isBonus ? " (brinde)" : i.isTasting ? " (degustação)" : ""}`).join(", "),
            its.reduce((t, { i }) => t + n(i.quantity), 0),
            n(s.subtotal), n(s.discount), n(s.serviceFee), n(s.total),
            s.amountReceived === null ? null : n(s.amountReceived),
            s.changeAmount === null ? null : n(s.changeAmount),
            u ?? "—", s.canceledAt, s.cancelReason,
          ];
        }),
      };
    },
  },

  /* ---------- Itens vendidos (uma linha por item) ---------- */
  "vendas-itens": {
    label: "Itens vendidos",
    perm: "vendas",
    async build(user, q) {
      const S = schema.sales, I = schema.saleItems, P = schema.products;
      const where = salesWhere(user, { q: q("q"), de: q("de"), ate: q("ate"), status: q("status") });
      const rows = await db
        .select({ i: I, s: S, product: P.name, sku: P.sku, user: schema.users.name })
        .from(I)
        .innerJoin(S, eq(I.saleId, S.id))
        .innerJoin(P, eq(I.productId, P.id))
        .leftJoin(schema.users, eq(S.createdBy, schema.users.id))
        .where(where)
        .orderBy(desc(S.createdAt), P.name)
        .limit(MAX_ROWS);
      return {
        name: "Itens vendidos",
        columns: [
          { h: "Código da venda", w: 15 }, { h: "Data e hora", t: "date" }, { h: "Situação", w: 12 },
          { h: "Pagamento", w: 22 }, { h: "Produto", w: 34 }, { h: "SKU", w: 14 },
          { h: "Qtd.", t: "qty" }, { h: "Preço de referência", t: "money" }, { h: "Preço cobrado", t: "money" },
          { h: "Total", t: "money" }, { h: "Bonificação", w: 12 }, { h: "Degustação", w: 12 }, { h: "Responsável" },
        ],
        rows: rows.map(({ i, s, product, sku, user: u }) => [
          saleCode(s.saleNumber), s.createdAt, s.status === "CANCELED" ? "Cancelada" : "Concluída",
          paymentLabel(s.paymentMethod, [i]), product, sku, n(i.quantity), n(i.originalUnitPrice), n(i.appliedUnitPrice),
          n(i.total), i.isBonus ? "Sim" : "Não", i.isTasting ? "Sim" : "Não", u ?? "—",
        ]),
      };
    },
  },

  /* ---------- Bonificações ---------- */
  bonificacoes: {
    label: "Bonificações",
    perm: "bonificacoes",
    async build(user, q) {
      const { saleItems: I, sales: S, products: P } = schema;
      const rows = await db
        .select({ i: I, s: S, product: P.name, sku: P.sku, unit: P.unit, user: schema.users.name })
        .from(I)
        .innerJoin(S, eq(I.saleId, S.id))
        .innerJoin(P, eq(I.productId, P.id))
        .leftJoin(schema.users, eq(S.createdBy, schema.users.id))
        .where(bonusWhere(user, { q: q("q"), de: q("de"), ate: q("ate") }))
        .orderBy(desc(S.createdAt))
        .limit(MAX_ROWS);
      return {
        name: "Bonificações",
        columns: [
          { h: "Data e hora", t: "date" }, { h: "Venda", w: 11 }, { h: "Produto", w: 34 }, { h: "SKU", w: 14 },
          { h: "Unidade", w: 9 }, { h: "Qtd.", t: "qty" }, { h: "Valor cobrado", t: "money" },
          { h: "Valor de referência", t: "money" }, { h: "Responsável" },
        ],
        rows: rows.map(({ i, s, product, sku, unit, user: u }) => [
          s.createdAt, saleCode(s.saleNumber), product, sku, unit, n(i.quantity), n(i.total),
          round(n(i.quantity) * n(i.originalUnitPrice)), u ?? "—",
        ]),
      };
    },
  },

  /* ---------- Produtos ---------- */
  produtos: {
    label: "Produtos",
    perm: "produtos",
    async build(_user, q) {
      const P = schema.products;
      const rows = await db
        .select({ p: P, category: schema.categories.name })
        .from(P)
        .leftJoin(schema.categories, eq(P.categoryId, schema.categories.id))
        .where(productsWhere(q("q")))
        .orderBy(P.name)
        .limit(MAX_ROWS);
      return {
        name: "Produtos",
        columns: [
          { h: "SKU", w: 14 }, { h: "Produto", w: 34 }, { h: "Categoria", w: 18 }, { h: "Descrição", w: 36 },
          { h: "Unidade", w: 9 }, { h: "Preço de venda", t: "money" }, { h: "Custo", t: "money" },
          { h: "Margem (%)", t: "qty" }, { h: "Estoque", t: "qty" }, { h: "Estoque mínimo", t: "qty" },
          { h: "Status", w: 10 }, { h: "Cadastrado em", t: "date" },
        ],
        rows: rows.map(({ p, category }) => {
          const sale = n(p.salePrice), cost = n(p.costPrice);
          return [
            p.sku, p.name, category, p.description, p.unit, sale, cost,
            sale > 0 ? round(((sale - cost) / sale) * 100, 1) : null,
            n(p.stockQuantity), n(p.minimumStock), p.active ? "Ativo" : "Inativo", p.createdAt,
          ];
        }),
      };
    },
  },

  /* ---------- Estoque (posição atual) ---------- */
  estoque: {
    label: "Estoque",
    perm: "estoque",
    async build(_user, q) {
      const P = schema.products;
      const rows = await db
        .select({ p: P, category: schema.categories.name })
        .from(P)
        .leftJoin(schema.categories, eq(P.categoryId, schema.categories.id))
        .where(stockWhere({ q: q("q"), low: q("low") }))
        .orderBy(P.name)
        .limit(MAX_ROWS);
      return {
        name: "Estoque",
        columns: [
          { h: "SKU", w: 14 }, { h: "Produto", w: 34 }, { h: "Categoria", w: 18 }, { h: "Unidade", w: 9 },
          { h: "Saldo", t: "qty" }, { h: "Estoque mínimo", t: "qty" }, { h: "Situação", w: 12 },
          { h: "Custo unitário", t: "money" }, { h: "Valor em estoque (custo)", t: "money", w: 22 },
          { h: "Preço de venda", t: "money" },
        ],
        rows: rows.map(({ p, category }) => {
          const qty = n(p.stockQuantity), cost = n(p.costPrice);
          return [
            p.sku, p.name, category, p.unit, qty, n(p.minimumStock),
            qty <= n(p.minimumStock) ? "Baixo" : "OK", cost, round(qty * cost), n(p.salePrice),
          ];
        }),
      };
    },
  },

  /* ---------- Movimentações de estoque ---------- */
  movimentacoes: {
    label: "Movimentações de estoque",
    perm: "movimentacoes",
    async build(_user, q) {
      const M = schema.stockMovements;
      const rows = await db
        .select({ m: M, product: schema.products.name, sku: schema.products.sku, user: schema.users.name })
        .from(M)
        .innerJoin(schema.products, eq(M.productId, schema.products.id))
        .leftJoin(schema.users, eq(M.createdBy, schema.users.id))
        .where(movementsWhere({ q: q("q"), tipo: q("tipo") }))
        .orderBy(desc(M.createdAt))
        .limit(MAX_ROWS);
      return {
        name: "Movimentações",
        columns: [
          { h: "Data e hora", t: "date" }, { h: "Produto", w: 34 }, { h: "SKU", w: 14 }, { h: "Tipo", w: 22 },
          { h: "Qtd.", t: "qty" }, { h: "Saldo anterior", t: "qty" }, { h: "Saldo novo", t: "qty" },
          { h: "Responsável" }, { h: "Observação", w: 36 },
        ],
        rows: rows.map(({ m, product, sku, user: u }) => [
          m.createdAt, product, sku, MOVEMENT_LABELS[m.movementType], n(m.quantity),
          n(m.previousBalance), n(m.newBalance), u ?? "—", m.notes,
        ]),
      };
    },
  },

  /* ---------- Auditoria (somente administrador) ---------- */
  auditoria: {
    label: "Auditoria",
    perm: "admin",
    async build(_user, q) {
      const A = schema.auditLogs;
      const rows = await db
        .select({ a: A, user: schema.users.name })
        .from(A)
        .leftJoin(schema.users, eq(A.userId, schema.users.id))
        .where(auditWhere({ de: q("de"), ate: q("ate"), acao: q("acao"), usuario: q("usuario"), q: q("q") }))
        .orderBy(desc(A.createdAt), desc(A.id))
        .limit(MAX_ROWS);
      return {
        name: "Auditoria",
        columns: [{ h: "Data", t: "date" }, { h: "Usuário", w: 24 }, { h: "Ação", w: 30 }, { h: "Detalhes", w: 70 }],
        rows: rows.map(({ a, user: u }) => [a.createdAt, u ?? "—", AUDIT_ACTIONS[a.action]?.label ?? a.action, describeAudit(a.action, a.entityId, a.details)]),
      };
    },
  },

  /* ---------- Caixas fechados ---------- */
  caixa: {
    label: "Caixas fechados",
    perm: "caixa",
    async build() {
      const C = schema.cashRegisters;
      const rows = await db
        .select({ c: C, user: schema.users.name })
        .from(C)
        .leftJoin(schema.users, eq(C.openedBy, schema.users.id))
        .where(eq(C.status, "CLOSED"))
        .orderBy(desc(C.closedAt))
        .limit(MAX_ROWS);
      return {
        name: "Caixa",
        columns: [
          { h: "Abertura", t: "date" }, { h: "Fechamento", t: "date" }, { h: "Aberto por" },
          { h: "Valor inicial", t: "money" }, { h: "Vendas", t: "int" }, { h: "Canceladas", t: "int" },
          { h: "Faturamento", t: "money" }, { h: "Dinheiro", t: "money" }, { h: "PIX", t: "money" },
          { h: "Crédito", t: "money" }, { h: "Débito", t: "money" }, { h: "Bonificações (qtd.)", t: "qty" },
          { h: "Bonificações (referência)", t: "money", w: 22 }, { h: "Degustações (qtd.)", t: "qty" }, { h: "Degustações (referência)", t: "money", w: 22 }, { h: "Estornos em dinheiro", t: "money" },
          { h: "Dinheiro esperado", t: "money" }, { h: "Dinheiro contado", t: "money" },
          { h: "Diferença", t: "money" }, { h: "Observações", w: 36 },
        ],
        rows: rows.map(({ c, user: u }) => {
          const s = c.closingSummary as CashSummary | null;
          return [
            c.openedAt, c.closedAt, u ?? "—", n(c.openingAmount), s?.salesCount ?? null, s?.canceledCount ?? null,
            s?.revenue ?? null, s?.cash ?? null, s?.pix ?? null, s?.credit ?? null, s?.debit ?? null,
            s?.bonusQty ?? null, s?.bonusRef ?? null, s?.tastingQty ?? null, s?.tastingRef ?? null, s?.cashRefunds ?? null,
            c.expectedAmount === null ? null : n(c.expectedAmount),
            c.countedAmount === null ? null : n(c.countedAmount),
            c.difference === null ? null : n(c.difference), c.notes,
          ];
        }),
      };
    },
  },
};
