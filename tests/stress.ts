import "./harness";
import { run } from "./harness";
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
    const u = { id: op1.id, name: "x", username: "x", role: "OPERATOR" as const, permissions: [] };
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

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passaram`);
  await pool.end();
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
