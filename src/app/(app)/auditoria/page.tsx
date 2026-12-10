import { count, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ExportMenu } from "@/components/export-button";
import { Pagination } from "@/components/pagination";
import { requireAdmin } from "@/lib/auth";
import { auditWhere } from "@/lib/audit-filters";
import { AUDIT_ACTIONS, AUDIT_GROUPS, describeAudit, type AuditLevel } from "@/lib/audit-labels";
import { fmtDateTime } from "@/lib/labels";
import { normalizeParams, pageNum } from "@/lib/params";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 50;

const LEVEL_STYLE: Record<AuditLevel, string> = {
  normal: "bg-stone-100 text-stone-700",
  attention: "bg-amber-100 text-amber-800",
  critical: "bg-red-100 text-red-800",
};

type SP = { de?: string; ate?: string; acao?: string; usuario?: string; q?: string; page?: string };

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = normalizeParams(await searchParams);
  const page = pageNum(sp.page);
  const where = auditWhere(sp);
  const A = schema.auditLogs;

  const [{ total }] = await db.select({ total: count() }).from(A).where(where);
  const [rows, users] = await Promise.all([
    db
      .select({ a: A, user: schema.users.name })
      .from(A)
      .leftJoin(schema.users, eq(A.userId, schema.users.id))
      .where(where)
      .orderBy(desc(A.createdAt), desc(A.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).orderBy(schema.users.name),
  ]);

  const params = { de: sp.de, ate: sp.ate, acao: sp.acao, usuario: sp.usuario, q: sp.q };
  const items = rows.map(({ a, user }) => ({
    id: a.id,
    when: fmtDateTime(a.createdAt),
    user: user ?? (a.action.startsWith("LOGIN") || a.action === "PASSWORD_RESET_CLI" ? "—" : "Sistema"),
    def: AUDIT_ACTIONS[a.action] ?? { label: a.action, group: "Outros", level: "normal" as AuditLevel },
    text: describeAudit(a.action, a.entityId, a.details),
  }));

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Auditoria</h1>
          <p className="mt-1 text-sm text-stone-500">Quem fez o quê e quando. {total.toLocaleString("pt-BR")} registro(s).</p>
        </div>
        <ExportMenu items={[{ tipo: "auditoria", label: "Auditoria" }]} params={params} />
      </div>

      <form className="mb-4 grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap">
        <div><label className="label" htmlFor="de">De</label><input id="de" type="date" name="de" defaultValue={sp.de} className="input" /></div>
        <div><label className="label" htmlFor="ate">Até</label><input id="ate" type="date" name="ate" defaultValue={sp.ate} className="input" /></div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="acao">Ação</label>
          <select id="acao" name="acao" defaultValue={sp.acao ?? ""} className="input">
            <option value="">Todas</option>
            {AUDIT_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {Object.entries(AUDIT_ACTIONS).filter(([, d]) => d.group === g).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="usuario">Usuário</label>
          <select id="usuario" name="usuario" defaultValue={sp.usuario ?? ""} className="input">
            <option value="">Todos</option>
            <option value="none">Sem usuário (login falho, sistema)</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        <div className="col-span-2 sm:col-span-1"><label className="label" htmlFor="q">Buscar</label><input id="q" name="q" defaultValue={sp.q} placeholder="usuário, venda, IP..." className="input sm:w-48" /></div>
        <button className="btn-primary col-span-2 sm:col-span-1">Filtrar</button>
      </form>

      <ul className="space-y-3 md:hidden">
        {items.length === 0 && <li className="card px-4 py-8 text-center text-sm text-stone-500">Nenhum registro encontrado.</li>}
        {items.map((i) => (
          <li key={i.id} className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_STYLE[i.def.level])}>{i.def.label}</span>
              <span className="text-xs text-stone-500">{i.when}</span>
            </div>
            <p className="mt-2 break-words text-sm">{i.text || "—"}</p>
            <p className="mt-1 text-xs text-stone-500">{i.user}</p>
          </li>
        ))}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">Data</th>
              <th className="px-4 py-3 font-medium">Usuário</th>
              <th className="px-4 py-3 font-medium">Ação</th>
              <th className="px-4 py-3 font-medium">Detalhes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {items.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-stone-500">Nenhum registro encontrado.</td></tr>}
            {items.map((i) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap px-4 py-2.5">{i.when}</td>
                <td className="whitespace-nowrap px-4 py-2.5">{i.user}</td>
                <td className="px-4 py-2.5"><span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_STYLE[i.def.level])}>{i.def.label}</span></td>
                <td className="max-w-md break-words px-4 py-2.5 text-stone-700">{i.text || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={Math.ceil(total / PAGE_SIZE)} params={params} />
    </div>
  );
}
