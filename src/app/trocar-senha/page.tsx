import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { PasswordForm } from "./password-form";

export const metadata = { title: "Alterar senha" };

export default async function ChangePasswordPage() {
  const user = await requireSession();
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <h1 className="text-xl font-semibold">{user.mustChangePassword ? "Defina uma nova senha" : "Alterar senha"}</h1>
        <p className="mt-1 text-sm text-stone-500">
          {user.mustChangePassword
            ? "Você entrou com uma senha temporária. Escolha uma senha só sua para continuar."
            : "Por segurança, você sairá dos outros aparelhos onde estiver logado."}
        </p>
        <div className="card mt-5 p-6"><PasswordForm /></div>
        {!user.mustChangePassword && <p className="mt-4 text-center text-sm"><Link className="underline" href="/">Voltar ao sistema</Link></p>}
      </div>
    </main>
  );
}
