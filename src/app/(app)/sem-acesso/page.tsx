import { ShieldOff } from "lucide-react";
import { requireUser } from "@/lib/auth";

export default async function SemAcessoPage() {
  await requireUser();
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <ShieldOff className="mx-auto h-12 w-12 text-stone-400" />
      <h1 className="mt-4 text-xl font-semibold">Sem acesso a nenhuma tela</h1>
      <p className="mt-2 text-sm text-stone-500">Seu usuário ainda não tem permissões. Peça a um administrador para liberar o que você precisa.</p>
    </div>
  );
}
