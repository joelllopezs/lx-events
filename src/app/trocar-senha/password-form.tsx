"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { changePasswordAction, type ChangePasswordState } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState<ChangePasswordState, FormData>(changePasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="current" className="label">Senha atual</label>
        <input id="current" name="current" type="password" className="input" autoComplete="current-password" autoFocus required />
      </div>
      <div>
        <label htmlFor="next" className="label">Nova senha</label>
        <input id="next" name="next" type="password" className="input" autoComplete="new-password" minLength={8} required />
        <p className="mt-1 text-xs text-stone-500">Mínimo 8 caracteres. Não use o seu usuário nem senhas comuns como 12345678.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="label">Repita a nova senha</label>
        <input id="confirm" name="confirm" type="password" className="input" autoComplete="new-password" required />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        Salvar nova senha
      </button>
    </form>
  );
}
