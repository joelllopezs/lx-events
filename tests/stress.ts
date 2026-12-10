import "./harness";
import { run, als } from "./harness";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, schema, pool } from "./db-pg";
import { signSession } from "../src/lib/session";

// SEGURANÇA: o teste APAGA as tabelas. Só roda contra Postgres local.
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "")) {
  console.error("Recusado: DATABASE_URL precisa apontar para um Postgres LOCAL de teste (o teste apaga os dados).");
  process.exit(3);
}

const results: { name: string; ok: boolean; note: string }[] = [];
const check = (name: string, ok: boolean, note = "") => { results.push({ name, ok, note }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${note ? "  — " + note : ""}`); };
const uuid = () => crypto.randomUUID();

async function mkUser(username: string, role: "ADMIN" | "MANAGER" | "OPERATOR", permissions: string[] | null = null, active = true) {
  const [u] = await db.insert(schema.users).values({ name: username, username, role, permissions, active, passwordHash: await bcrypt.hash("senha123", 4) }).returning();
  return { id: u.id, token: await signSession(u.id) };
}
const initial = new Map<string, number>();
async function mkProduct(name: string, stock: number, price = 10) {
  const [p] = await db.insert(schema.products).values({ name, sku: name.toUpperCase() + uuid().slice(0, 4), salePrice: price.toFixed(2), stockQuantity: String(stock) }).returning();
  initial.set(p.id, stock);
  return p;
}
async function stockOf(id: string) { const [p] = await db.select().from(schema.products).where(eq(schema.products.id, id)); return Number(p.stockQuantity); }

async function main() {
  const pdv = await import("../src/app/(app)/pdv/actions");
  const vendas = await import("../src/app/(app)/vendas/actions");
  const caixa = await import("../src/app/(app)/caixa/actions");
  const prod = await import("../src/app/(app)/produtos/actions");
  const est = await import("../src/app/(app)/estoque/actions");
  const login = await import("../src/app/login/actions");
  const filters = await import("../src/lib/report-filters");

  await db.execute(sql`truncate sales, sale_items, stock_movements, cash_registers, products, users, audit_logs, settings restart identity cascade`);
  const admin = await mkUser("admin", "ADMIN");
  const op1 = await mkUser("op1", "OPERATOR");
  const op2 = await mkUser("op2", "OPERATOR");
  const mgr = await mkUser("mgr", "MANAGER", ["dashboard", "vendas", "cancelar_vendas"]); // sem ver_todas_vendas

  const sale = (tok: string, items: { productId: string; quantity: number }[], extra: Record<string, unknown> = {}) =>
    run(tok, () => pdv.createSaleAction({ idempotencyKey: uuid(), items, saleMode: "NORMAL", discount: 0, paymentMethod: "PIX", ...extra }));

  const openR = await run(op1.token, () => pdv.openCashAction("100"));
  check("abrir caixa", openR.ok);

  // T1 – venda simultânea não pode vender mais que o estoque
  {
    const p = await mkProduct("limitado", 10);
    const rs = await Promise.all(Array.from({ length: 40 }, (_, i) => sale(i % 2 ? op1.token : op2.token, [{ productId: p.id, quantity: 1 }])));
    const okN = rs.filter((r) => r.ok).length;
    const st = await stockOf(p.id);
    check("T1 oversell: 40 vendas simultâneas, estoque 10", okN === 10 && st === 0, `vendas ok=${okN}, estoque final=${st}`);
  }
  // T2 – mesma chave de idempotência em paralelo => 1 venda
  {
    const p = await mkProduct("idem", 100);
    const key = uuid();
    const rs = await Promise.all(Array.from({ length: 25 }, () => run(op1.token, () => pdv.createSaleAction({ idempotencyKey: key, items: [{ productId: p.id, quantity: 1 }], saleMode: "NORMAL", discount: 0, paymentMethod: "PIX" }))));
    const [{ n }] = await db.execute<{ n: number }>(sql`select count(*)::int n from sales where idempotency_key = ${key}`).then((r) => r.rows);
    check("T2 idempotência: 25 cliques com a mesma chave", n === 1 && (await stockOf(p.id)) === 99, `vendas=${n}, estoque=${await stockOf(p.id)}`);
    // T2b – outro usuário reutiliza a chave e recebe dados da venda alheia
    const leak = await run(op2.token, () => pdv.createSaleAction({ idempotencyKey: key, items: [{ productId: p.id, quantity: 1 }], saleMode: "NORMAL", discount: 0, paymentMethod: "PIX" }));
    check("T2b chave de outro usuário não devolve a venda dele", !(leak.ok && leak.data?.duplicate), leak.ok ? "VAZOU venda de outro usuário" : "");
  }
  // T3 – quantidade fracionária minúscula = item grátis?
  {
    const p = await mkProduct("fracao", 5, 10);
    const r = await sale(op1.token, [{ productId: p.id, quantity: 0.0004 }]);
    const st = await stockOf(p.id);
    check("T3 quantidade 0,0004 deve ser rejeitada", !r.ok, r.ok ? `aceita! total=${r.data?.total}, estoque=${st}` : "");
  }
  // T4 – desconto de 100% em venda normal
  {
    await db.insert(schema.settings).values({ key: "allow_discount", value: "true" }).onConflictDoUpdate({ target: schema.settings.key, set: { value: "true" } });
    const p = await mkProduct("desc", 5, 10);
    const r = await sale(op1.token, [{ productId: p.id, quantity: 1 }], { discount: 10, paymentMethod: null });
    check("T4 desconto de 100% sem bonificação deve ser rejeitado", !r.ok, r.ok ? "aceito: venda de R$0 sem pagamento" : "");
    await db.update(schema.settings).set({ value: "false" }).where(eq(schema.settings.key, "allow_discount"));
  }
  // T5 – valores absurdos
  {
    const p = await mkProduct("absurdo", 5, 10);
    const r = await sale(op1.token, [{ productId: p.id, quantity: 1 }], { paymentMethod: "CASH", amountReceived: 1e15 });
    check("T5 valor recebido absurdo gera erro claro", !r.ok && !/inesperado/i.test(r.ok ? "" : r.error), r.ok ? "aceito" : r.error);
    const r2 = await sale(op1.token, [{ productId: p.id, quantity: 9999 }]);
    check("T5b quantidade 9999 sem estoque é barrada", !r2.ok);
  }
  // T6 – fechar caixa enquanto vendas entram
  {
    let leaked = 0;
    for (let round = 0; round < 12; round++) {
      await db.execute(sql`update cash_registers set status='CLOSED', closed_at=now() where status='OPEN'`);
      await run(op1.token, () => pdv.openCashAction("0"));
      const p = await mkProduct("corrida" + round, 1000);
      const sales = Array.from({ length: 12 }, () => sale(op1.token, [{ productId: p.id, quantity: 1 }]));
      const closing = new Promise((r) => setTimeout(r, 15 * (round % 4))).then(() => run(op1.token, () => caixa.closeCashAction("0", "teste")));
      await Promise.all([...sales, closing]);
      const rows = await db.execute<{ n: number }>(sql`
        select count(*)::int n from sales s join cash_registers c on c.id = s.cash_register_id
        where c.status='CLOSED' and s.created_at > c.closed_at`).then((r) => r.rows);
      const [c] = await db.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "CLOSED")).orderBy(sql`closed_at desc`).limit(1);
      const sum = (c.closingSummary as { salesCount: number } | null)?.salesCount ?? 0;
      const [{ real }] = await db.execute<{ real: number }>(sql`select count(*)::int real from sales where cash_register_id=${c.id} and status='COMPLETED'`).then((r) => r.rows);
      if (rows[0].n > 0 || sum !== real) leaked++;
    }
    check("T6 fechamento de caixa x vendas simultâneas (12 rodadas)", leaked === 0, `rodadas com venda fora do fechamento=${leaked}`);
    await run(op1.token, () => pdv.openCashAction("50")).catch(() => {});
  }
  // T7 – cancelamento: IDOR e dupla
  {
    const [open] = await db.select().from(schema.cashRegisters).where(eq(schema.cashRegisters.status, "OPEN"));
    if (!open) await run(op1.token, () => pdv.openCashAction("0"));
    const p = await mkProduct("cancel", 10);
    const r = await sale(op1.token, [{ productId: p.id, quantity: 2 }]);
    const id = r.ok ? r.data!.id : "";
    const c = await run(mgr.token, () => vendas.cancelSaleAction(id, "tentativa indevida"));
    check("T7 gerente SEM 'ver todas as vendas' não cancela venda de outro", !c.ok, c.ok ? "cancelou venda alheia" : "");
    const cs = await Promise.all(Array.from({ length: 10 }, () => run(admin.token, () => vendas.cancelSaleAction(id, "motivo ok"))));
    check("T8 10 cancelamentos simultâneos restauram estoque 1x", (await stockOf(p.id)) === 10 && cs.filter((x) => x.ok).length === 1, `estoque=${await stockOf(p.id)}, ok=${cs.filter((x) => x.ok).length}`);
  }
  // T9 – autorização
  {
    const p = await mkProduct("auth", 5);
    const a = await run(op1.token, () => est.stockEntryAction(p.id, "5", ""));
    check("T9 operador não dá entrada de estoque", !a.ok);
    const b = await run(op1.token, () => prod.toggleProductAction(p.id, false));
    check("T9b operador não desativa produto", !b.ok);
    const ghost = await mkUser("inativo", "OPERATOR", null, false);
    const c = await run(ghost.token, () => pdv.openCashAction("1"));
    check("T9c usuário inativo com token válido é barrado", !c.ok);
    const bonus = await sale(op1.token, [{ productId: p.id, quantity: 1 }], { saleMode: "BONUS", paymentMethod: null });
    check("T9d operador sem permissão não bonifica", !bonus.ok);
    const none = await run(undefined, () => est.stockEntryAction(p.id, "5", ""));
    check("T9e sem sessão é barrado", !none.ok);
  }
  // T10 – entradas absurdas em produto/estoque
  {
    const r1 = await run(admin.token, () => prod.saveProductAction({ name: "Caro", sku: "X1", salePrice: "99999999999999", costPrice: "0", minimumStock: "0" }));
    check("T10 preço astronômico dá erro claro", !r1.ok && !/inesperado/i.test(r1.ok ? "" : r1.error), r1.ok ? "aceito" : r1.error);
    const r2 = await run(admin.token, () => prod.saveProductAction({ name: "Img", sku: "X2", salePrice: "1", costPrice: "0", minimumStock: "0", imageUrl: "javascript:alert(1)" }));
    check("T10b imagem javascript: é rejeitada", !r2.ok);
    const p = await mkProduct("est", 1);
    const r3 = await run(admin.token, () => est.stockEntryAction(p.id, "1e30", ""));
    check("T10c entrada de estoque 1e30 dá erro claro", !r3.ok && !/inesperado/i.test(r3.ok ? "" : r3.error), r3.ok ? "aceito" : r3.error);
    const r4 = await run(admin.token, () => est.stockEntryAction("nao-e-uuid", "1", ""));
    check("T10d id inválido dá erro claro", !r4.ok && !/inesperado/i.test(r4.ok ? "" : r4.error), r4.ok ? "" : r4.error);
  }
  // T11 – parâmetros de URL maliciosos
  {
    const u = { id: op1.id, name: "x", username: "x", mustChangePassword: false, role: "OPERATOR" as const, permissions: [] };
    let e1 = "", e2 = "";
    try { filters.salesWhere(u, { q: ["a", "b"] as unknown as string }); } catch (e) { e1 = String(e); }
    check("T11 ?q=a&q=b não derruba a página", !e1, e1);
    try { const w = filters.salesWhere(u, { de: "2026-13-45" }); await db.select().from(schema.sales).where(w); } catch (e) { e2 = String(e).slice(0, 80); }
    check("T11b data inválida (2026-13-45) não derruba a página", !e2, e2);
    let e3 = "";
    try { const w = filters.salesWhere({ ...u, permissions: ["ver_todas_vendas"] }, { q: "%" }); const rows = await db.select().from(schema.sales).where(w); void rows; } catch (e) { e3 = String(e); }
    check("T11c busca com % não quebra", !e3, e3);
  }
  // T12 – força bruta no login
  {
    const t0 = Date.now();
    let blocked = 0;
    for (let i = 0; i < 40; i++) {
      const fd = new FormData(); fd.set("username", "admin"); fd.set("password", "errada" + i);
      const r = await run(undefined, () => login.loginAction({}, fd));
      if (/muitas|aguarde|bloquead/i.test(r.error ?? "")) blocked++;
    }
    check("T12 40 tentativas de senha errada são limitadas", blocked > 0, `bloqueadas=${blocked}, ${Date.now() - t0}ms`);
  }

  // T13 – login correto funciona; usuário inexistente tem o mesmo custo de tempo
  {
    await db.execute(sql`delete from audit_logs where action='LOGIN_FAILED'`);
    const fd = new FormData(); fd.set("username", "admin"); fd.set("password", "senha123");
    const r = await run(undefined, () => login.loginAction({}, fd)).then(() => "sem redirect", (e) => String(e.message));
    check("T13 login correto redireciona", r === "REDIRECT:/", r);
    const time = async (u: string) => { const t = performance.now(); const f = new FormData(); f.set("username", u); f.set("password", "errada!!"); await run(undefined, () => login.loginAction({}, f)); return performance.now() - t; };
    const tReal = await time("op1"); const tGhost = await time("fantasma");
    check("T13b usuário inexistente não responde bem mais rápido (enumeração)", tGhost > 30, `(hash de teste custo 4 no existente) existente=${tReal.toFixed(0)}ms, inexistente=${tGhost.toFixed(0)}ms`);
  }
  // T14 – vendas com vários produtos em ordem diferente, em paralelo (deadlock)
  {
    const a = await mkProduct("multiA", 500); const b = await mkProduct("multiB", 500); const c = await mkProduct("multiC", 500);
    await db.execute(sql`update cash_registers set status='CLOSED', closed_at=now() where status='OPEN'`);
    await run(op1.token, () => pdv.openCashAction("0"));
    const orders = [[a, b, c], [c, b, a], [b, a, c], [c, a, b]];
    const rs = await Promise.all(Array.from({ length: 60 }, (_, i) => sale(i % 2 ? op1.token : op2.token, orders[i % 4].map((p) => ({ productId: p.id, quantity: 1 })))));
    const okN = rs.filter((r) => r.ok).length;
    const errs = [...new Set(rs.filter((r) => !r.ok).map((r) => (r.ok ? "" : r.error)))];
    check("T14 60 vendas multi-produto em ordens diferentes", okN === 60 && (await stockOf(a.id)) === 440, `ok=${okN}, erros=${errs.join("|")}`);
    const [{ n }] = await db.execute<{ n: number }>(sql`select count(*)::int n from audit_logs where action='SALE_CREATE'`).then((r) => r.rows);
    check("T14b toda venda tem auditoria", n >= 60, `logs=${n}`);
  }
  // T15 – consistência final: saldo do produto == soma das movimentações
  {
    // saldo atual == saldo inicial + soma de todas as movimentações (nada some, nada duplica)
    const rows = await db.execute<{ id: string; stock: string; soma: string; quebras: number }>(sql`
      select p.id, p.stock_quantity::text stock,
        coalesce((select sum(quantity) from stock_movements m where m.product_id = p.id), 0)::text soma,
        (select count(*)::int from stock_movements m where m.product_id = p.id and m.new_balance <> m.previous_balance + m.quantity) quebras
      from products p`).then((r) => r.rows);
    const bad = rows.filter((r) => initial.has(r.id) && (Math.abs(initial.get(r.id)! + Number(r.soma) - Number(r.stock)) > 1e-9 || r.quebras > 0));
    check("T15 saldo de cada produto bate com a cadeia de movimentações", bad.length === 0, `divergentes=${bad.length}`);
    const [neg] = await db.execute<{ n: number }>(sql`select count(*)::int n from products where stock_quantity < 0`).then((r) => r.rows);
    check("T15b nenhum estoque negativo", neg.n === 0);
  }

  // T16 – recibo: acesso, conteúdo e configurações
  {
    const rec = await import("../src/lib/receipt");
    const cfg = await import("../src/app/(app)/configuracoes/actions");
    const { fmtQty } = await import("../src/lib/receipt-config");
    const asUser = async (u: { id: string }, role: "ADMIN" | "MANAGER" | "OPERATOR", permissions: string[]) => ({ id: u.id, name: "x", username: "x", mustChangePassword: false, role, permissions });
    const pa = await mkProduct("recibo-a", 50, 8);
    const pk = await mkProduct("recibo-kg", 50, 20);
    await db.execute(sql`update cash_registers set status='CLOSED', closed_at=now() where status='OPEN'`);
    await run(op1.token, () => pdv.openCashAction("0"));
    const r1 = await sale(op1.token, [{ productId: pa.id, quantity: 2 }, { productId: pk.id, quantity: 0.25 }], { paymentMethod: "CASH", amountReceived: 50 });
    const id1 = r1.ok ? r1.data!.id : "";
    const own = await rec.loadReceiptSale(await asUser(op1, "OPERATOR", ["pdv"]), id1);
    check("T16 autor carrega o próprio recibo", !!own && own.items.length === 2 && own.total === 21 && own.change === 29, own ? `total=${own.total}, troco=${own.change}` : "null");
    const other = await rec.loadReceiptSale(await asUser(op2, "OPERATOR", ["vendas", "pdv"]), id1);
    check("T16b outro operador NÃO carrega recibo alheio", other === null);
    const mgrNo = await rec.loadReceiptSale(await asUser(mgr, "MANAGER", ["vendas", "cancelar_vendas"]), id1);
    check("T16c gerente sem 'ver todas as vendas' NÃO carrega recibo alheio", mgrNo === null);
    const mgrYes = await rec.loadReceiptSale(await asUser(mgr, "MANAGER", ["vendas", "ver_todas_vendas"]), id1);
    check("T16d gerente com 'ver todas' carrega", !!mgrYes);
    const adm = await rec.loadReceiptSale(await asUser(admin, "ADMIN", []), id1);
    check("T16e administrador carrega", !!adm);
    check("T16f id inválido / inexistente devolve null", (await rec.loadReceiptSale(await asUser(admin, "ADMIN", []), "nao-e-id")) === null && (await rec.loadReceiptSale(await asUser(admin, "ADMIN", []), uuid())) === null);
    const rb = await sale(op1.token, [{ productId: pa.id, quantity: 1 }], { saleMode: "BONUS", paymentMethod: null });
    // operador sem bonificação é barrado: usa admin para criar a bonificação
    const rbAdm = await sale(admin.token, [{ productId: pa.id, quantity: 1 }], { saleMode: "BONUS", paymentMethod: null });
    const bonus = rbAdm.ok ? await rec.loadReceiptSale(await asUser(admin, "ADMIN", []), rbAdm.data!.id) : null;
    check("T16g bonificação: item marcado e texto sem pagamento", !!bonus && bonus.items[0].kind === "BONUS" && /Bonificação/.test(bonus.methodLabel) && bonus.total === 0, bonus ? bonus.methodLabel : "null");
    void rb;
    await run(admin.token, () => vendas.cancelSaleAction(id1, "teste de recibo"));
    const canc = await rec.loadReceiptSale(await asUser(admin, "ADMIN", []), id1);
    check("T16h venda cancelada traz status e motivo", canc?.status === "CANCELED" && canc.cancelReason === "teste de recibo");
    check("T16i fmtQty", fmtQty(2) === "2" && fmtQty(1.5) === "1,5" && fmtQty(0.125) === "0,125" && fmtQty(0.1 + 0.2) === "0,3", [fmtQty(2), fmtQty(1.5), fmtQty(0.1 + 0.2)].join(" "));

    const good = { name: "Lanchonete do Zé", doc: "12.345.678/0001-90", address: "Rua A, 10", phone: "(14) 99999-0000", footer: "Volte sempre", width: "58", autoPrint: true, showOperator: false };
    const s1 = await run(admin.token, () => cfg.saveReceiptSettingsAction(good));
    const loaded = await rec.getReceiptSettings();
    check("T17 admin salva dados do recibo e eles voltam iguais", s1.ok && loaded.name === good.name && loaded.width === "58" && loaded.autoPrint === true && loaded.showOperator === false, JSON.stringify(loaded).slice(0, 90));
    check("T17b operador não altera dados do recibo", !(await run(op1.token, () => cfg.saveReceiptSettingsAction(good))).ok);
    check("T17c largura inválida é rejeitada", !(await run(admin.token, () => cfg.saveReceiptSettingsAction({ ...good, width: "100" }))).ok);
    check("T17d nome gigante é rejeitado", !(await run(admin.token, () => cfg.saveReceiptSettingsAction({ ...good, name: "x".repeat(500) }))).ok);
    check("T17e nome vazio é rejeitado", !(await run(admin.token, () => cfg.saveReceiptSettingsAction({ ...good, name: "  " }))).ok);

    // T18 – renderização real da página (HTML)
    try {
      const { renderToStaticMarkup } = await import("react-dom/server");
      const page = (await import("../src/app/recibo/[id]/page")).default;
      const render = async (user: typeof admin, id: string, sp: Record<string, string>) => {
        const el = await run(user.token, () => page({ params: Promise.resolve({ id }), searchParams: Promise.resolve(sp) }));
        return renderToStaticMarkup(el as never);
      };
      const html = await render(admin, id1, { tipo: "recibo" });
      check("T18 HTML do recibo: dados, aviso não fiscal, cancelada, 58mm", html.includes("Lanchonete do Zé") && html.includes("12.345.678/0001-90") && html.includes("CUPOM NÃO FISCAL") && html.includes("VENDA CANCELADA") && html.includes("size: 58mm"));
      check("T18b atendente oculto quando desativado", !html.includes("Atendente:"));
      const ped = await render(admin, id1, { tipo: "pedido", w: "80" });
      check("T18c pedido não mostra preços nem pagamento", ped.includes("PEDIDO") && !ped.includes("R$") && !ped.includes("Pagamento") && ped.includes("size: 80mm"));
      const emb = await render(admin, id1, { embed: "1" });
      check("T18d modo embed sem botões de tela", !emb.includes("Imprimir"));
      let denied = "";
      try { await render(op2, id1, {}); } catch (e) { denied = String((e as Error).message); }
      check("T18e página de recibo alheio dá 404", /NEXT_NOT_FOUND|not.?found/i.test(denied), denied.slice(0, 60));
      const html2 = await render(admin, "teste", { tipo: "recibo" });
      check("T18f recibo de teste renderiza com bonificação/degustação", html2.includes("BONIFICAÇÃO") && html2.includes("DEGUSTAÇÃO"));
    } catch (e) {
      check("T18 renderização da página", false, String((e as Error).message).slice(0, 160));
    }
  }

  // T19 – cabeçalhos: o recibo é impresso em iframe do mesmo site, então não pode haver DENY / frame-ancestors 'none'
  {
    // @ts-expect-error next.config.mjs não tem tipos
    const cfg = (await import("../next.config.mjs")).default as { headers: () => Promise<{ headers: { key: string; value: string }[] }[]> };
    const hs = (await cfg.headers())[0].headers;
    const xfo = hs.find((h) => h.key === "X-Frame-Options")?.value;
    const csp = hs.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    check("T19 cabeçalhos permitem iframe do mesmo site (impressão) mas não de outros", xfo === "SAMEORIGIN" && csp.includes("frame-ancestors 'self'") && !csp.includes("frame-ancestors 'none'"), `${xfo} | ${csp.slice(0, 40)}`);
  }

  // T20 – telas responsivas: cada lista existe em 2 versões (cartões no celular + tabela no desktop)
  {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const render = async (mod: string, sp: Record<string, string> = {}) => {
      const page = (await import(mod)).default;
      const el = await run(admin.token, () => page({ searchParams: Promise.resolve(sp) }));
      return renderToStaticMarkup(el as never);
    };
    const [prodRow] = await db.select().from(schema.products).limit(1);
    const [saleRow] = await db.select().from(schema.sales).orderBy(sql`sale_number desc`).limit(1);
    const pages: [string, string, string[]][] = [
      ["produtos", "../src/app/(app)/produtos/page", [prodRow.name]],
      ["estoque", "../src/app/(app)/estoque/page", [prodRow.name]],
      ["movimentacoes", "../src/app/(app)/movimentacoes/page", ["Saldo:"]],
      ["vendas", "../src/app/(app)/vendas/page", ["#" + String(saleRow.saleNumber).padStart(6, "0")]],
      ["caixa", "../src/app/(app)/caixa/page", ["Caixas fechados"]],
      ["bonificacoes", "../src/app/(app)/bonificacoes/page", []],
      ["dashboard", "../src/app/(app)/page", ["Últimas vendas"]],
    ];
    for (const [name, mod, mustHave] of pages) {
      try {
        const html = await render(mod);
        const cards = html.includes("md:hidden");
        const table = /hidden[^"]*md:block/.test(html);
        const content = mustHave.every((t) => html.includes(t));
        // o conteúdo-chave precisa aparecer nas duas versões (cartão e tabela)
        const twice = mustHave.length === 0 || mustHave.every((t) => html.split(t).length - 1 >= 2) || name === "caixa" || name === "dashboard";
        check(`T20 ${name}: cartões (celular) + tabela (desktop) renderizam`, cards && table && content && twice, `cartões=${cards} tabela=${table} conteúdo=${content} nas2versões=${twice}`);
      } catch (e) {
        check(`T20 ${name} renderiza`, false, String((e as Error).message).slice(0, 150));
      }
    }
  }

  // ================= COMANDAS / MESAS =================
  {
    const tabsA = await import("../src/app/(app)/comandas/actions");
    const rec = await import("../src/lib/receipt");
    const setSetting = (key: string, value: string) => db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
    const waiter1 = op1, waiter2 = op2;
    const noTabs = await mkUser("sem-comanda", "OPERATOR", ["pdv"]);
    const boss = await mkUser("gerente-comanda", "MANAGER", ["comandas", "remover_itens_comanda", "vendas", "ver_todas_vendas"]);
    const open = (tok: string, label: string) => run(tok, () => tabsA.openTabAction(label));
    const tabItemsOf = (tabId: string) => db.select().from(schema.tabItems).where(eq(schema.tabItems.tabId, tabId));
    const qtyOf = async (tabId: string, pid?: string) => (await tabItemsOf(tabId)).filter((i) => !pid || i.productId === pid).reduce((a, i) => a + Number(i.quantity), 0);
    const closeAll = () => db.execute(sql`update cash_registers set status='CLOSED', closed_at=now() where status='OPEN'`);
    await closeAll();
    await run(op1.token, () => pdv.openCashAction("0"));

    // T21 – recurso desligado / permissão / nome
    await setSetting("tabs_enabled", "false");
    check("T21 comandas desligadas: ninguém abre comanda", !(await open(waiter1.token, "Mesa X")).ok);
    await setSetting("tabs_enabled", "true");
    await setSetting("service_fee_percent", "10");
    check("T21b sem permissão 'comandas' é barrado", !(await open(noTabs.token, "Mesa Y")).ok);
    const t1 = await open(waiter1.token, "Mesa 1");
    check("T21c abre comanda", t1.ok);
    const dup = await open(waiter2.token, "mesa 1");
    check("T21d nome repetido (maiúsc./minúsc.) em comanda aberta é recusado com mensagem clara", !dup.ok && /já existe/i.test(dup.ok ? "" : dup.error), dup.ok ? "aceito" : dup.error);
    check("T21e nome vazio e gigante são recusados", !(await open(waiter1.token, "   ")).ok && !(await open(waiter1.token, "x".repeat(200))).ok);
    const tid = t1.ok ? t1.data!.id : "";

    // T22 – lançar itens em paralelo por dois garçons
    const pa = await mkProduct("com-a", 1000, 10);
    const pb = await mkProduct("com-b", 1000, 5);
    const adds = await Promise.all(Array.from({ length: 30 }, (_, i) => run(i % 2 ? waiter1.token : waiter2.token, () => tabsA.addItemAction(tid, pa.id, 1))));
    check("T22 30 lançamentos simultâneos do mesmo produto somam 30", adds.every((r) => r.ok) && (await qtyOf(tid, pa.id)) === 30, `soma=${await qtyOf(tid, pa.id)} falhas=${adds.filter((r) => !r.ok).length}`);
    check("T22b lançar NÃO baixa o estoque (só ao fechar a conta)", (await stockOf(pa.id)) === 1000);
    check("T22c quantidade fracionária minúscula / negativa recusada", !(await run(waiter1.token, () => tabsA.addItemAction(tid, pa.id, 0.0004))).ok && !(await run(waiter1.token, () => tabsA.addItemAction(tid, pa.id, -3))).ok);
    check("T22d id inválido recusado com mensagem clara", await run(waiter1.token, () => tabsA.addItemAction("xx", pa.id, 1)).then((r) => !r.ok && !/inesperado/i.test(r.ok ? "" : r.error)));

    // T23 – enviar para a cozinha
    await run(waiter1.token, () => tabsA.addItemAction(tid, pb.id, 2));
    const sends = await Promise.all([1, 2, 3, 4].map((i) => run(i % 2 ? waiter1.token : waiter2.token, () => tabsA.sendToKitchenAction(tid))));
    check("T23 4 'enviar pedido' simultâneos: só um envia", sends.filter((r) => r.ok).length === 1, `ok=${sends.filter((r) => r.ok).length}`);
    check("T23b itens ficam marcados como enviados", (await tabItemsOf(tid)).every((i) => i.sentAt && i.sentBatch));
    check("T23c enviar de novo sem itens novos é recusado", !(await run(waiter1.token, () => tabsA.sendToKitchenAction(tid))).ok);
    const sentRow = (await tabItemsOf(tid)).find((i) => i.productId === pb.id)!;
    await run(waiter1.token, () => tabsA.changeItemAction(sentRow.id, 1));
    const after = (await tabItemsOf(tid)).filter((i) => i.productId === pb.id);
    check("T23d aumentar item JÁ enviado cria linha nova (cozinha só recebe o novo)", after.length === 2 && after.filter((i) => !i.sentAt).length === 1 && (await qtyOf(tid, pb.id)) === 3);

    // T24 – remover o que já foi enviado
    const locked = await run(waiter1.token, () => tabsA.removeItemAction(sentRow.id));
    check("T24 garçom NÃO remove item já enviado", !locked.ok && (await tabItemsOf(tid)).some((i) => i.id === sentRow.id));
    const dec = await run(waiter1.token, () => tabsA.changeItemAction(sentRow.id, -1));
    check("T24b garçom NÃO diminui item já enviado", !dec.ok);
    const unsentRow = after.find((i) => !i.sentAt)!;
    check("T24c garçom remove item AINDA não enviado", (await run(waiter1.token, () => tabsA.removeItemAction(unsentRow.id))).ok);
    check("T24d gerente remove item enviado e fica na auditoria", (await run(boss.token, () => tabsA.removeItemAction(sentRow.id))).ok && (await db.execute<{ n: number }>(sql`select count(*)::int n from audit_logs where action='TAB_ITEM_REMOVE'`).then((r) => r.rows[0].n)) >= 1);

    // T25 – fechar conta: preço congelado, taxa de serviço, estoque, recibo
    await run(waiter1.token, () => tabsA.addItemAction(tid, pb.id, 4)); // 4 x 5,00 = 20 ; + 30 x 10 = 300 → subtotal 320
    await db.update(schema.products).set({ salePrice: "99.00" }).where(eq(schema.products.id, pa.id)); // preço do cardápio muda depois
    const c0 = await run(waiter2.token, () => tabsA.closeTabAction(tid, { paymentMethod: "CASH", amountReceived: 400, discount: 0, applyServiceFee: true }));
    check("T25 fecha a conta", c0.ok, c0.ok ? "" : c0.error);
    if (c0.ok) {
      const [sl] = await db.select().from(schema.sales).where(eq(schema.sales.id, c0.data!.id));
      check("T25b usa o preço da hora do lançamento (não o novo) e soma taxa de 10%", Number(sl.subtotal) === 320 && Number(sl.serviceFee) === 32 && Number(sl.total) === 352 && Number(sl.changeAmount) === 48, `subtotal=${sl.subtotal} taxa=${sl.serviceFee} total=${sl.total} troco=${sl.changeAmount}`);
      check("T25c venda ligada à comanda e comanda FECHADA", sl.tabId === tid && (await db.select().from(schema.tabs).where(eq(schema.tabs.id, tid)))[0].status === "CLOSED");
      check("T25d estoque baixa SÓ agora, uma vez", (await stockOf(pa.id)) === 970 && (await stockOf(pb.id)) === 1000 - 4, `a=${await stockOf(pa.id)} b=${await stockOf(pb.id)}`);
      const rs = await rec.loadReceiptSale({ id: admin.id, name: "a", username: "a", mustChangePassword: false, role: "ADMIN", permissions: [] }, c0.data!.id);
      check("T25e recibo traz comanda e taxa de serviço", rs?.tabLabel === "Mesa 1" && rs.serviceFee === 32);
    }
    check("T25f lançar item em comanda fechada é recusado", !(await run(waiter1.token, () => tabsA.addItemAction(tid, pa.id, 1))).ok);

    // T26 – fechamento simultâneo
    const t2 = await open(waiter1.token, "Mesa 2");
    const t2id = t2.ok ? t2.data!.id : "";
    const pc = await mkProduct("com-c", 100, 7);
    await run(waiter1.token, () => tabsA.addItemAction(t2id, pc.id, 3));
    const closes = await Promise.all(Array.from({ length: 10 }, (_, i) => run(i % 2 ? waiter1.token : waiter2.token, () => tabsA.closeTabAction(t2id, { paymentMethod: "PIX", discount: 0, applyServiceFee: false }))));
    const [{ n: nSales }] = await db.execute<{ n: number }>(sql`select count(*)::int n from sales where tab_id=${t2id}`).then((r) => r.rows);
    check("T26 10 fechamentos simultâneos geram UMA venda e baixam o estoque UMA vez", nSales === 1 && (await stockOf(pc.id)) === 97 && closes.some((r) => r.ok), `vendas=${nSales} estoque=${await stockOf(pc.id)}`);

    // T27 – falhas não deixam sujeira
    const t3 = await open(waiter1.token, "Mesa 3");
    const t3id = t3.ok ? t3.data!.id : "";
    const pLow = await mkProduct("com-pouco", 1, 8);
    await run(waiter1.token, () => tabsA.addItemAction(t3id, pLow.id, 3));
    const noStock = await run(waiter1.token, () => tabsA.closeTabAction(t3id, { paymentMethod: "PIX", discount: 0, applyServiceFee: false }));
    check("T27 estoque insuficiente: erro claro e a comanda continua ABERTA", !noStock.ok && /estoque/i.test(noStock.ok ? "" : noStock.error) && (await db.select().from(schema.tabs).where(eq(schema.tabs.id, t3id)))[0].status === "OPEN" && (await stockOf(pLow.id)) === 1, noStock.ok ? "" : noStock.error);
    await db.execute(sql`delete from tab_items where tab_id=${t3id}`);
    const empty = await run(waiter1.token, () => tabsA.closeTabAction(t3id, { paymentMethod: "PIX", discount: 0, applyServiceFee: false }));
    check("T27b comanda vazia não fecha", !empty.ok);
    await run(waiter1.token, () => tabsA.addItemAction(t3id, pa.id, 1));
    await closeAll();
    const noCash = await run(waiter1.token, () => tabsA.closeTabAction(t3id, { paymentMethod: "PIX", discount: 0, applyServiceFee: false }));
    check("T27c sem caixa aberto não fecha, comanda segue aberta", !noCash.ok && /caixa/i.test(noCash.ok ? "" : noCash.error) && (await db.select().from(schema.tabs).where(eq(schema.tabs.id, t3id)))[0].status === "OPEN");
    await run(op1.token, () => pdv.openCashAction("0"));
    const lowRecv = await run(waiter1.token, () => tabsA.closeTabAction(t3id, { paymentMethod: "CASH", amountReceived: 1, discount: 0, applyServiceFee: false }));
    check("T27d dinheiro insuficiente é recusado", !lowRecv.ok);

    // T28 – lançar itens enquanto a conta fecha: nada se perde
    let lost = 0;
    const pr = await mkProduct("com-corrida", 5000, 3);
    for (let r = 0; r < 12; r++) {
      const tt = await open(waiter1.token, `Corrida ${r}`);
      const ttid = tt.ok ? tt.data!.id : "";
      await run(waiter1.token, () => tabsA.addItemAction(ttid, pr.id, 1));
      const adds2 = Array.from({ length: 6 }, (_, i) => new Promise((res) => setTimeout(res, i * 4)).then(() => run(waiter2.token, () => tabsA.addItemAction(ttid, pr.id, 1))));
      const cl = run(waiter1.token, () => tabsA.closeTabAction(ttid, { paymentMethod: "PIX", discount: 0, applyServiceFee: false }));
      const res = await Promise.all([cl, ...adds2]);
      const okAdds = (res.slice(1) as { ok: boolean }[]).filter((x) => x.ok).length;
      const [sl] = await db.select().from(schema.sales).where(eq(schema.sales.tabId, ttid));
      const soldQty = sl ? (await db.select().from(schema.saleItems).where(eq(schema.saleItems.saleId, sl.id))).reduce((a, i) => a + Number(i.quantity), 0) : 0;
      const tabQty = await qtyOf(ttid);
      if (!sl || soldQty !== tabQty || tabQty !== 1 + okAdds) lost++;
    }
    check("T28 12 rodadas de 'lançar item' x 'fechar conta': nenhum item perdido ou cobrado a mais", lost === 0, `rodadas com divergência=${lost}`);

    // T29 – cancelar
    const t4 = await open(waiter1.token, "Mesa 4");
    const t4id = t4.ok ? t4.data!.id : "";
    check("T29 comanda vazia: garçom cancela", (await run(waiter1.token, () => tabsA.cancelTabAction(t4id, ""))).ok);
    const t5 = await open(waiter1.token, "Mesa 5");
    const t5id = t5.ok ? t5.data!.id : "";
    await run(waiter1.token, () => tabsA.addItemAction(t5id, pa.id, 1));
    check("T29b comanda com itens: garçom NÃO cancela", !(await run(waiter1.token, () => tabsA.cancelTabAction(t5id, "desisti"))).ok);
    check("T29c gerente exige motivo", !(await run(boss.token, () => tabsA.cancelTabAction(t5id, " "))).ok);
    check("T29d gerente cancela com motivo; nome fica livre de novo", (await run(boss.token, () => tabsA.cancelTabAction(t5id, "cliente saiu"))).ok && (await open(waiter1.token, "Mesa 5")).ok);
    check("T29e estoque não mexeu no cancelamento", (await stockOf(pa.id)) === 970);

    // T30 – telas e impressão renderizam
    try {
      const { renderToStaticMarkup } = await import("react-dom/server");
      const rend = async (mod: string, user: typeof admin, props: Record<string, unknown>) => {
        const page = (await import(mod)).default;
        return renderToStaticMarkup((await run(user.token, () => page(props))) as never);
      };
      const open6 = await open(waiter1.token, "Mesa 6");
      const id6 = open6.ok ? open6.data!.id : "";
      await run(waiter1.token, () => tabsA.addItemAction(id6, pa.id, 2));
      await run(waiter1.token, () => tabsA.sendToKitchenAction(id6));
      const lote = (await tabItemsOf(id6))[0].sentBatch!;
      const list = await rend("../src/app/(app)/comandas/page", waiter1, { searchParams: Promise.resolve({}) });
      check("T30 lista de comandas mostra a mesa aberta e o total", list.includes("Mesa 6") && list.replace(/\u00a0/g, " ").includes("R$ 198,00"));
      const det = await rend("../src/app/(app)/comandas/[id]/page", waiter1, { params: Promise.resolve({ id: id6 }) });
      check("T30b tela da comanda mostra produto, botões e total", det.includes("Fechar conta") && det.includes("Enviar pedido") && det.includes("com-a") && det.includes("enviado"));
      const kit = await rend("../src/app/comanda/[id]/imprimir/page", waiter1, { params: Promise.resolve({ id: id6 }), searchParams: Promise.resolve({ tipo: "cozinha", lote, embed: "1" }) });
      check("T30c pedido da cozinha: mesa e itens, sem preço", kit.includes("Mesa 6") && kit.includes("PEDIDO") && !kit.includes("R$"));
      const bill = await rend("../src/app/comanda/[id]/imprimir/page", waiter1, { params: Promise.resolve({ id: id6 }), searchParams: Promise.resolve({ tipo: "conta", n: "3", embed: "1" }) });
      check("T30d conta: taxa 10%, total e divisão por 3", bill.includes("CONFERÊNCIA DE CONTA") && bill.includes("Taxa de serviço (10%)") && bill.includes("Dividido por 3"));
      let denied = "";
      try { await rend("../src/app/comanda/[id]/imprimir/page", noTabs, { params: Promise.resolve({ id: id6 }), searchParams: Promise.resolve({}) }); } catch (e) { denied = String((e as Error).message); }
      check("T30e impressão de comanda sem permissão dá 404", /NOT_FOUND/.test(denied), denied.slice(0, 50));
      if (c0.ok) {
        const rc = await rend("../src/app/recibo/[id]/page", admin, { params: Promise.resolve({ id: c0.data!.id }), searchParams: Promise.resolve({}) });
        check("T30f recibo da venda de comanda mostra 'Comanda: Mesa 1' e taxa", rc.includes("Comanda: Mesa 1") && rc.includes("Taxa de serviço"));
      }
    } catch (e) {
      check("T30 renderização das telas de comanda", false, String((e as Error).message).slice(0, 200));
    }
    await setSetting("tabs_enabled", "false");
  }

  // T31 – consistência final do estoque (inclui produtos das comandas)
  {
    const rows = await db.execute<{ id: string; stock: string; soma: string; quebras: number }>(sql`
      select p.id, p.stock_quantity::text stock,
        coalesce((select sum(quantity) from stock_movements m where m.product_id = p.id), 0)::text soma,
        (select count(*)::int from stock_movements m where m.product_id = p.id and m.new_balance <> m.previous_balance + m.quantity) quebras
      from products p`).then((r) => r.rows);
    const bad = rows.filter((r) => initial.has(r.id) && Math.abs(initial.get(r.id)! + Number(r.soma) - Number(r.stock)) > 1e-9);
    check("T31 saldo de TODOS os produtos bate com o histórico (após comandas)", bad.length === 0, `divergentes=${bad.length}`);
  }

  // T32 – monitoramento: health check e privacidade do Sentry
  {
    const health = await import("../src/app/api/health/route");
    const ok = await health.GET();
    const body = await ok.json();
    check("T32 /api/health responde ok com o banco no ar", ok.status === 200 && body.status === "ok" && body.db === "ok", JSON.stringify(body));
    check("T32b /api/health não expõe dados (só status, db e ms)", Object.keys(body).sort().join() === "db,ms,status");
    const realExecute = db.execute.bind(db);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).execute = async () => { throw new Error("banco fora"); };
    const down = await health.GET();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).execute = realExecute;
    check("T32c banco fora do ar => 503 (o monitor dispara alerta)", down.status === 503 && (await down.json()).status === "error");

    const { reportError } = await import("../src/lib/monitoring");
    let threw = false;
    try { delete process.env.SENTRY_DSN; reportError(new Error("x")); } catch { threw = true; }
    check("T32d reportError sem DSN não lança erro", !threw);

    // O Sentry NUNCA pode levar cookie, senha, e-mail ou cabeçalhos
    const Sentry = await import("@sentry/node");
    const { sentryOptions } = await import("../src/lib/sentry-options");
    const sent: string[] = [];
    Sentry.init({
      ...sentryOptions("https://publickey@o0.ingest.sentry.io/1"),
      transport: () => ({ send: async (env: unknown) => { sent.push(JSON.stringify(env)); return {}; }, flush: async () => true }),
    });
    // valores montados em tempo de execução: o Sentry anexa trechos do código-fonte ao erro e não pode
    // achar os "segredos" escritos literalmente aqui
    const T = ["TOK", "SECRETO"].join("_"), P = ["SEN", "SECRETA"].join("_"), E = ["quem", "cliente.com"].join("@"), IP = [1, 2, 3, 4].join("."), CK = ["pdv", "session"].join("_");
    Sentry.withScope((scope) => {
      scope.setUser({ id: "u1", email: E, ip_address: IP });
      scope.setSDKProcessingMetadata({ normalizedRequest: { url: `http://x/login?senha=${P}`, headers: { cookie: `${CK}=${T}`, authorization: `Bearer ${T}` }, cookies: { [CK]: T }, data: { password: P } } });
      Sentry.captureException(new Error("falha de teste"));
    });
    await Sentry.flush(2000);
    const all = sent.join("");
    check("T32e Sentry envia o erro", all.includes("falha de teste"), `${sent.length} envelope(s)`);
    check("T32f Sentry NÃO envia cookie, senha, token, e-mail nem IP", !all.includes(T) && !all.includes(P) && !all.includes(E) && !all.includes(IP) && !all.includes(CK), [T, P, E, IP, CK].filter((x) => all.includes(x)).join(", "));
    await Sentry.close(1000);
  }

  // ================= SENHA TEMPORÁRIA, DESBLOQUEIO E AUDITORIA =================
  {
    const usersA = await import("../src/app/(app)/usuarios/actions");
    const pwA = await import("../src/app/trocar-senha/actions");
    const rec2 = await import("../src/lib/admin-recovery");
    const thr = await import("../src/lib/login-throttle");
    const { REPORTS } = await import("../src/lib/reports");
    const redirectOf = async (fn: () => Promise<unknown>) => { try { await fn(); return "sem redirect"; } catch (e) { return String((e as Error).message); } };
    const loginAs = (u: string, p: string) => { const f = new FormData(); f.set("username", u); f.set("password", p); return run(undefined, async () => { const r = await redirectOf(() => login.loginAction({}, f)); return r; }); };
    const loginRes = async (u: string, p: string) => { const f = new FormData(); f.set("username", u); f.set("password", p); let out = "sem redirect"; await run(undefined, async () => { try { const r = await login.loginAction({}, f); out = r.error ?? "ok"; } catch (e) { out = String((e as Error).message); } }); return out; };
    const clean = () => db.execute(sql`delete from audit_logs where action in ('LOGIN_FAILED','LOGIN_UNLOCK','PASSWORD_FAILED')`);
    await clean();
    const nowSec = () => Math.floor(Date.now() / 1000);

    const boss = await mkUser("chefe", "ADMIN");
    const maria = await mkUser("maria", "OPERATOR");
    const mariaOldToken = await signSession(maria.id, nowSec() - 120); // sessão emitida há 2 min (antes da redefinição)

    // T33 – redefinição pelo administrador
    const bad1 = await run(op1.token, () => usersA.resetPasswordAction(maria.id));
    check("T33 operador NÃO redefine senha de ninguém", !bad1.ok);
    check("T33b admin não redefine a própria senha por aqui", !(await run(boss.token, () => usersA.resetPasswordAction(boss.id))).ok);
    check("T33c id inválido recusado", !(await run(boss.token, () => usersA.resetPasswordAction("xx"))).ok);
    const rs0 = await run(boss.token, () => usersA.resetPasswordAction(maria.id));
    const temp = rs0.ok ? rs0.data!.password : "";
    check("T33d gera senha temporária legível (XXXX-XXXX-XXXX, sem 0/O/1/l/I)", rs0.ok && /^[A-HJ-NP-Za-km-z2-9]{4}-[A-HJ-NP-Za-km-z2-9]{4}-[A-HJ-NP-Za-km-z2-9]{4}$/.test(temp), temp);
    const auditTxt = await db.execute<{ t: string }>(sql`select string_agg(coalesce(details::text,'') || coalesce(entity_id,''), ' ') t from audit_logs where action='USER_PASSWORD_RESET'`).then((r) => r.rows[0].t ?? "");
    check("T33e a senha temporária NUNCA aparece na auditoria", !!temp && !auditTxt.includes(temp));
    const [mRow] = await db.select().from(schema.users).where(eq(schema.users.id, maria.id));
    check("T33f usuário marcado: troca obrigatória + hash novo (não é a senha em texto)", mRow.mustChangePassword === true && mRow.passwordHash !== temp && !!mRow.passwordChangedAt);

    // T34 – senha temporária bloqueia tudo até trocar
    const blocked = await run(maria.token, () => pdv.openCashAction("1"));
    check("T34 com senha temporária as ações do sistema são recusadas ('Troque sua senha')", !blocked.ok && /troque sua senha/i.test(blocked.ok ? "" : blocked.error), blocked.ok ? "" : blocked.error);
    const redir = await redirectOf(async () => { const page = (await import("../src/app/(app)/page")).default; await run(maria.token, () => page({ searchParams: Promise.resolve({}) })); });
    check("T34b abrir qualquer tela leva para /trocar-senha", redir === "REDIRECT:/trocar-senha", redir);
    const admOnly = await run(maria.token, () => usersA.unlockUserAction(maria.id));
    check("T34c senha temporária não habilita nem ações de admin", !admOnly.ok);
    check("T34d a sessão ANTIGA (de antes da redefinição) foi derrubada", !(await run(mariaOldToken, () => pdv.openCashAction("1"))).ok && (await run(mariaOldToken, () => pdv.openCashAction("1"))).ok === false && /sessão expirada/i.test(await run(mariaOldToken, () => pdv.openCashAction("1")).then((r) => (r.ok ? "" : r.error))));
    check("T34e login com a senha antiga falha e com a temporária vai para /trocar-senha", (await loginRes("maria", "senha123")).includes("incorretos") && (await loginRes("maria", temp)) === "REDIRECT:/trocar-senha");

    // T35 – troca de senha
    const mariaTemp = await signSession(maria.id); // sessão nova (depois da redefinição), como a do login
    const change = (tok: string, cur: string, nxt: string, conf = nxt) => { const f = new FormData(); f.set("current", cur); f.set("next", nxt); f.set("confirm", conf); return run(tok, async () => { try { return (await pwA.changePasswordAction({}, f)).error ?? "ok"; } catch (e) { return String((e as Error).message); } }); };
    check("T35 senha atual errada é recusada", /incorreta/i.test(await change(mariaTemp, "errada-1234", "NovaSenha#2026")));
    check("T35b senha fraca (12345678) recusada", /comum/i.test(await change(mariaTemp, temp, "12345678")));
    check("T35c senha curta recusada", /8 caracteres/i.test(await change(mariaTemp, temp, "abc12")));
    check("T35d senha com o nome do usuário recusada", /usuário/i.test(await change(mariaTemp, temp, "maria-2026!")));
    check("T35e nova igual à atual recusada", /diferente/i.test(await change(mariaTemp, temp, temp)));
    check("T35f confirmação diferente recusada", /confirmação/i.test(await change(mariaTemp, temp, "NovaSenha#2026", "NovaSenha#2027")));
    let newTok = "";
    const okChange = await run(mariaTemp, async () => { let r = ""; try { r = (await pwA.changePasswordAction({}, (() => { const f = new FormData(); f.set("current", temp); f.set("next", "NovaSenha#2026"); f.set("confirm", "NovaSenha#2026"); return f; })())).error ?? "ok"; } catch (e) { r = String((e as Error).message); } newTok = als.getStore()?.token ?? ""; return r; });
    check("T35g troca com sucesso e redireciona para o sistema", okChange === "REDIRECT:/", okChange);
    const [m2] = await db.select().from(schema.users).where(eq(schema.users.id, maria.id));
    check("T35h flag de troca obrigatória é limpa", m2.mustChangePassword === false);
    check("T35i a pessoa continua logada com a sessão nova", newTok !== "" && newTok !== mariaTemp && (await run(newTok, () => pdv.openCashAction("1"))).ok !== undefined && !/troque sua senha|sessão expirada/i.test(await run(newTok, () => pdv.openCashAction("1")).then((r) => (r.ok ? "" : r.error))));
    const staleToken = await signSession(maria.id, nowSec() - 300);
    check("T35j sessões emitidas antes da troca (ex.: cookie roubado) deixam de valer", /sessão expirada/i.test(await run(staleToken, () => pdv.openCashAction("1")).then((r) => (r.ok ? "" : r.error))));
    check("T35k a senha temporária não entra mais; a nova entra", (await loginRes("maria", temp)).includes("incorretos") && (await loginRes("maria", "NovaSenha#2026")) === "REDIRECT:/");
    let tooMany = "";
    for (let i = 0; i < 8; i++) tooMany = await change(newTok, "errada-" + i, "OutraSenha#2026");
    check("T35l adivinhar a senha atual na troca é limitado", /muitas tentativas/i.test(tooMany), tooMany);

    // T36 – senha definida pelo admin na edição de usuário também é temporária
    const edit1 = await run(boss.token, () => usersA.saveUserAction({ id: op2.id, name: "op2", username: "op2", password: "Definida#Admin1", role: "OPERATOR", permissions: null, active: true }));
    const [o2] = await db.select().from(schema.users).where(eq(schema.users.id, op2.id));
    check("T36 senha digitada pelo admin na edição vira temporária (troca obrigatória)", edit1.ok && o2.mustChangePassword === true);
    const create1 = await run(boss.token, () => usersA.saveUserAction({ name: "Novo", username: "novo1", password: "Inicial#Senha1", role: "OPERATOR", permissions: null, active: true }));
    const [n1] = await db.select().from(schema.users).where(eq(schema.users.username, "novo1"));
    check("T36b usuário novo nasce com troca obrigatória", create1.ok && n1.mustChangePassword === true);
    await db.update(schema.users).set({ mustChangePassword: false }).where(eq(schema.users.id, op2.id));

    // T37 – bloqueio por tentativas e desbloqueio pelo admin
    await clean();
    const lucas = await mkUser("lucas", "OPERATOR");
    for (let i = 0; i < 6; i++) await loginRes("lucas", "errada" + i);
    check("T37 após 6 erros o login de 'lucas' é bloqueado, mesmo com a senha certa", /muitas tentativas/i.test(await loginRes("lucas", "senha123")));
    const st1 = await thr.lockoutStatus(db, ["lucas", "chefe"]);
    check("T37b a tela de usuários enxerga o bloqueio", st1.get("lucas")?.blocked === true && !st1.get("chefe"), JSON.stringify([...st1]));
    check("T37c operador NÃO desbloqueia", !(await run(op1.token, () => usersA.unlockUserAction(lucas.id))).ok && /muitas tentativas/i.test(await loginRes("lucas", "senha123")));
    const un = await run(boss.token, () => usersA.unlockUserAction(lucas.id));
    check("T37d admin desbloqueia e o login funciona na hora", un.ok && (await loginRes("lucas", "senha123")) === "REDIRECT:/");
    const st2 = await thr.lockoutStatus(db, ["lucas"]);
    check("T37e depois do desbloqueio a tela mostra 0 falhas", (st2.get("lucas")?.failures ?? 0) === 0 && !st2.get("lucas")?.blocked);
    check("T37f o histórico NÃO foi apagado (falhas e desbloqueio seguem na auditoria)", (await db.execute<{ f: number; u: number }>(sql`select count(*) filter (where action='LOGIN_FAILED')::int f, count(*) filter (where action='LOGIN_UNLOCK')::int u from audit_logs`).then((r) => r.rows[0])).f >= 6);
    for (let i = 0; i < 6; i++) await loginRes("lucas", "errada" + i);
    check("T37g depois de desbloquear, 6 novos erros bloqueiam de novo (contagem recomeça)", /muitas tentativas/i.test(await loginRes("lucas", "senha123")));

    // T38 – recuperação de emergência (linha de comando)
    await db.update(schema.users).set({ active: false }).where(eq(schema.users.id, lucas.id));
    const emergency = await db.transaction(async (tx) => {
      const [u] = await tx.select().from(schema.users).where(eq(schema.users.id, lucas.id));
      return rec2.applyTempPassword(tx, u, null);
    });
    await db.update(schema.users).set({ active: true }).where(eq(schema.users.id, lucas.id));
    check("T38 comando de emergência: gera senha temporária, limpa o bloqueio e derruba sessões", /^\w{4}-\w{4}-\w{4}$/.test(emergency) && (await loginRes("lucas", emergency)) === "REDIRECT:/trocar-senha");

    // T39 – tela de auditoria
    await db.execute(sql`delete from audit_logs where action='SALE_CANCEL' and details->>'reason' like '%onerror%'`);
    await db.insert(schema.auditLogs).values({ userId: boss.id, action: "SALE_CANCEL", entity: "sale", entityId: "x", details: { number: 7, reason: "<img src=x onerror=alert(1)>" } });
    const rendA = async (user: { token: string }, sp: Record<string, string | string[]> = {}) => {
      const { renderToStaticMarkup } = await import("react-dom/server");
      const page = (await import("../src/app/(app)/auditoria/page")).default;
      return renderToStaticMarkup((await run(user.token, () => page({ searchParams: Promise.resolve(sp) }))) as never);
    };
    const full = await rendA(boss);
    check("T39 auditoria mostra ações com rótulos legíveis", full.includes("Falha de login") && full.includes("Venda") && full.includes("Cancelou venda"));
    check("T39b HTML malicioso nos detalhes aparece ESCAPADO (sem XSS)", !full.includes("<img src=x") && full.includes("&lt;img src=x"));
    check("T39c senhas nunca aparecem na tela de auditoria", !full.includes(temp) && !full.includes("NovaSenha#2026") && !full.includes("$2a$") && !full.includes("$2b$"));
    const onlyUnlock = await rendA(boss, { acao: "LOGIN_UNLOCK" });
    check("T39d filtro por ação mostra só essa ação (o texto do XSS some; o desbloqueio aparece)", !onlyUnlock.includes("&lt;img src=x") && onlyUnlock.includes("liberado"));
    const onlyLucas = await rendA(boss, { q: "lucas" });
    check("T39e busca por texto filtra as linhas", onlyLucas.includes("lucas") && !onlyLucas.includes("&lt;img src=x"));
    let crash = "";
    try { await rendA(boss, { q: ["a", "b"], acao: "NAO_EXISTE", usuario: "xx", de: "2026-13-45", ate: "lixo", page: "99999999999" }); await rendA(boss, { usuario: "none", q: "%_" }); } catch (e) { crash = String((e as Error).message); }
    check("T39f parâmetros maliciosos não derrubam a tela", !crash, crash.slice(0, 80));
    check("T39g operador e gerente NÃO abrem a auditoria", /REDIRECT/.test(await redirectOf(() => rendA(op1))) && /REDIRECT/.test(await redirectOf(() => rendA(mgr))));
    const rep = await REPORTS.auditoria.build({ id: boss.id, name: "c", username: "c", role: "ADMIN", permissions: [], mustChangePassword: false }, () => undefined);
    check("T39h exportação de auditoria monta a planilha", rep.rows.length > 0 && rep.columns.length === 4, `${rep.rows.length} linhas`);
    const { NextRequest } = await import("next/server");
    const exportRoute = await import("../src/app/(app)/exportar/[tipo]/route");
    const ex = (tok: string) => run(tok, () => exportRoute.GET(new NextRequest("http://x/exportar/auditoria?formato=csv"), { params: Promise.resolve({ tipo: "auditoria" }) }));
    check("T39i exportar auditoria: admin 200, operador e gerente 403", (await ex(boss.token)).status === 200 && (await ex(op1.token)).status === 403 && (await ex(mgr.token)).status === 403);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passaram`);
  await pool.end();
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
