import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { effectivePermissions, PERMISSIONS, ROLE_LABELS } from "@/lib/permissions";
import { fmtDateTime } from "@/lib/labels";
import { lockoutStatus } from "@/lib/login-throttle";
import { UserDialog, type UserRow } from "./user-dialog";

export const dynamic = "force-dynamic";

export default async function UsuariosPage() {
  const me = await requireAdmin();
  const rows = await db.select().from(schema.users).orderBy(desc(schema.users.active), schema.users.name);

  const lock = await lockoutStatus(db, rows.map((u) => u.username));
  const users: UserRow[] = rows.map((u) => ({
    id: u.id, name: u.name, username: u.username, role: u.role, active: u.active,
    permissions: u.permissions, // null = padrão do perfil
    mustChange: u.mustChangePassword,
    failures: lock.get(u.username)?.failures ?? 0,
    blocked: lock.get(u.username)?.blocked ?? false,
  }));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Usuários</h1>
          <p className="mt-1 text-sm text-stone-500">Crie acessos e defina o que cada pessoa enxerga e pode fazer.</p>
        </div>
        <UserDialog />
      </div>

      {/* Celular: cartões. Telas maiores: tabela */}
      <ul className="space-y-3 md:hidden">
        {rows.map((u, i) => (
          <li key={u.id} className={`card p-4 ${u.active ? "" : "opacity-60"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{u.name}{u.id === me.id && <span className="ml-2 text-xs text-stone-500">(você)</span>}</p>
                <p className="truncate text-xs text-stone-500">@{u.username}</p>
              </div>
              <UserDialog user={users[i]} isSelf={u.id === me.id} />
            </div>
            <p className="mt-2 text-sm">{ROLE_LABELS[u.role]} · {u.active ? "Ativo" : "Inativo"}</p>
            <Flags u={users[i]} />
            <p className="text-xs text-stone-500">{summary(u.role, u.permissions, u.canGiveBonus)}</p>
          </li>
        ))}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">Nome</th>
              <th className="px-4 py-3 font-medium">Usuário</th>
              <th className="px-4 py-3 font-medium">Perfil</th>
              <th className="px-4 py-3 font-medium">Acesso</th>
              <th className="px-4 py-3 font-medium">Criado em</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((u, i) => (
              <tr key={u.id} className={u.active ? "" : "text-stone-400"}>
                <td className="px-4 py-3 font-medium">{u.name}{u.id === me.id && <span className="ml-2 text-xs font-normal text-stone-500">(você)</span>}</td>
                <td className="px-4 py-3">@{u.username}</td>
                <td className="px-4 py-3">{ROLE_LABELS[u.role]}</td>
                <td className="max-w-xs px-4 py-3 text-xs text-stone-500">{summary(u.role, u.permissions, u.canGiveBonus)}</td>
                <td className="whitespace-nowrap px-4 py-3">{fmtDateTime(u.createdAt)}</td>
                <td className="px-4 py-3">{u.active ? "Ativo" : "Inativo"}<Flags u={users[i]} /></td>
                <td className="px-4 py-3"><div className="flex justify-end"><UserDialog user={users[i]} isSelf={u.id === me.id} /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function summary(role: "ADMIN" | "MANAGER" | "OPERATOR", custom: string[] | null, canGiveBonus: boolean) {
  if (role === "ADMIN") return "Acesso total";
  const eff = effectivePermissions(role, custom, canGiveBonus);
  const screens = PERMISSIONS.filter((p) => p.group === "Telas" && eff.includes(p.key)).map((p) => p.label);
  return `${custom ? "Personalizado" : "Padrão do perfil"} · ${screens.length} telas`;
}

function Flags({ u }: { u: UserRow }) {
  if (!u.mustChange && !u.blocked && u.failures === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {u.blocked && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">Bloqueado por tentativas</span>}
      {!u.blocked && u.failures > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">{u.failures} falha(s) de login</span>}
      {u.mustChange && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800">Senha temporária</span>}
    </div>
  );
}
