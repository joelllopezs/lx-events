"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, KeyRound, LockOpen, Pencil, Plus } from "lucide-react";
import { Modal, toast } from "@/components/ui";
import { PERMISSIONS, ROLE_DEFAULTS, ROLE_LABELS, type Role } from "@/lib/permissions";
import { resetPasswordAction, saveUserAction, unlockUserAction } from "./actions";

export type UserRow = {
  id: string; name: string; username: string; role: Role; active: boolean; permissions: string[] | null;
  mustChange: boolean; failures: number; blocked: boolean;
};

const GROUPS = ["Telas", "Dados e ações"] as const;

export function UserDialog({ user, isSelf }: { user?: UserRow; isSelf?: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [role, setRole] = useState<Role>(user?.role ?? "OPERATOR");
  const [custom, setCustom] = useState(user?.permissions !== null && user?.permissions !== undefined);
  const [perms, setPerms] = useState<string[]>(user?.permissions ?? ROLE_DEFAULTS[user?.role ?? "OPERATOR"]);
  const [pending, start] = useTransition();
  const [temp, setTemp] = useState<{ password: string; username: string } | null>(null);
  const router = useRouter();

  function resetPassword() {
    if (!user) return;
    if (!window.confirm(`Gerar uma senha temporária para ${user.name}? A senha atual deixa de valer e ${user.name} será desconectado(a) dos aparelhos.`)) return;
    setError("");
    start(async () => {
      const r = await resetPasswordAction(user.id);
      if (!r.ok) return setError(r.error);
      setTemp(r.data!);
      router.refresh();
    });
  }
  function unlock() {
    if (!user) return;
    setError("");
    start(async () => {
      const r = await unlockUserAction(user.id);
      if (!r.ok) return setError(r.error);
      toast("Usuário desbloqueado.");
      router.refresh();
    });
  }

  function changeRole(r: Role) {
    setRole(r);
    if (!custom) setPerms(ROLE_DEFAULTS[r]);
  }
  function toggleCustom(on: boolean) {
    setCustom(on);
    if (!on) setPerms(ROLE_DEFAULTS[role]);
  }
  const toggle = (k: string) => setPerms((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    start(async () => {
      const r = await saveUserAction({
        id: user?.id,
        name: f.get("name"),
        username: f.get("username"),
        password: f.get("password") || undefined,
        role,
        permissions: role === "ADMIN" || !custom ? null : perms,
        active: f.get("active") === "on",
      });
      if (!r.ok) return setError(r.error);
      toast(user ? "Usuário atualizado." : "Usuário criado.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      {user ? (
        <button className="btn-ghost px-3 py-1.5" onClick={() => setOpen(true)} aria-label={`Editar ${user.name}`}><Pencil className="h-4 w-4" /></button>
      ) : (
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Novo usuário</button>
      )}
      <Modal open={open} onClose={() => { setOpen(false); setTemp(null); }} title={temp ? "Senha temporária" : user ? "Editar usuário" : "Novo usuário"}>
        {temp ? (
          <div className="space-y-4 text-sm">
            <p>Passe esta senha para <b>{temp.username}</b>. Ela aparece <b>só agora</b>: se fechar esta tela, será preciso gerar outra.</p>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-300 bg-stone-50 px-4 py-3">
              <code className="select-all break-all text-xl font-semibold tracking-wide">{temp.password}</code>
              <button type="button" className="btn-ghost shrink-0 border border-stone-300" onClick={() => { void navigator.clipboard?.writeText(temp.password); toast("Senha copiada."); }}><Copy className="h-4 w-4" /> Copiar</button>
            </div>
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-blue-800">No primeiro acesso a pessoa será obrigada a escolher uma senha nova.</p>
            <div className="flex justify-end"><button className="btn-primary" onClick={() => { setOpen(false); setTemp(null); }}>Concluir</button></div>
          </div>
        ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label" htmlFor="u-name">Nome</label><input id="u-name" name="name" className="input" defaultValue={user?.name} required /></div>
            <div><label className="label" htmlFor="u-user">Usuário (login)</label><input id="u-user" name="username" className="input" defaultValue={user?.username} autoCapitalize="none" autoComplete="off" required /></div>
            <div><label className="label" htmlFor="u-pass">{user ? "Nova senha (opcional)" : "Senha"}</label><input id="u-pass" name="password" type="password" className="input" autoComplete="new-password" minLength={8} required={!user} placeholder={user ? "Deixe em branco para manter" : "Mínimo 8 caracteres"} /><p className="mt-1 text-xs text-stone-500">Senha definida aqui é temporária: a pessoa troca no primeiro acesso.</p></div>
          </div>

          <div>
            <label className="label" htmlFor="u-role">Perfil</label>
            <select id="u-role" className="input" value={role} onChange={(e) => changeRole(e.target.value as Role)} disabled={isSelf}>
              {(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
            <p className="mt-1 text-xs text-stone-500">
              {role === "ADMIN" && "Acesso total, inclusive Usuários e Configurações."}
              {role === "MANAGER" && "Vê tudo da operação (vendas de todos, custos, estoque, produtos). Não gerencia usuários nem configurações."}
              {role === "OPERATOR" && "Vende no PDV e vê apenas as próprias vendas."}
            </p>
          </div>

          {role !== "ADMIN" && (
            <fieldset className="rounded-lg border border-stone-200 p-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="h-4 w-4 accent-[#5b3a29]" checked={custom} onChange={(e) => toggleCustom(e.target.checked)} />
                Personalizar o que este usuário vê e faz
              </label>
              {GROUPS.map((g) => (
                <div key={g} className="mt-2">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">{g}</p>
                  <div className="grid gap-x-4 sm:grid-cols-2">
                    {PERMISSIONS.filter((p) => p.group === g).map((p) => (
                      <label key={p.key} className={`flex min-h-10 items-center gap-2 text-sm ${custom ? "cursor-pointer" : "opacity-60"}`}>
                        <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#5b3a29]" disabled={!custom} checked={perms.includes(p.key)} onChange={() => toggle(p.key)} />
                        {p.label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              {!custom && <p className="mt-2 text-xs text-stone-500">Usando o padrão do perfil {ROLE_LABELS[role]}. Marque a opção acima para ajustar item a item.</p>}
            </fieldset>
          )}

          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input name="active" type="checkbox" className="h-4 w-4 accent-[#5b3a29]" defaultChecked={user?.active ?? true} disabled={isSelf} />
            Usuário ativo (pode entrar no sistema)
          </label>

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {user && !isSelf && (
            <div className="space-y-2 rounded-lg border border-stone-200 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Acesso</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-ghost border border-stone-300" disabled={pending} onClick={resetPassword}><KeyRound className="h-4 w-4" /> Redefinir senha</button>
                {(user.blocked || user.failures > 0) && <button type="button" className="btn-ghost border border-stone-300" disabled={pending} onClick={unlock}><LockOpen className="h-4 w-4" /> Desbloquear{user.blocked ? "" : ` (${user.failures} falha${user.failures > 1 ? "s" : ""})`}</button>}
              </div>
              {user.mustChange && <p className="text-xs text-blue-800">Esta pessoa ainda não trocou a senha temporária.</p>}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancelar</button>
            <button className="btn-primary" disabled={pending}>{pending ? "Salvando..." : "Salvar"}</button>
          </div>
        </form>
        )}
      </Modal>
    </>
  );
}
