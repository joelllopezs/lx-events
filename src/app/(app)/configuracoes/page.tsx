import { db } from "@/db";
import { requirePermission } from "@/lib/auth";
import { getSetting } from "@/lib/stock";
import { SettingToggle } from "./toggle";

export const dynamic = "force-dynamic";

export default async function ConfiguracoesPage() {
  await requirePermission("configuracoes");
  const [neg, disc] = await Promise.all([getSetting(db, "allow_negative_stock"), getSetting(db, "allow_discount")]);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-5 text-2xl font-semibold">Configurações</h1>
      <div className="card divide-y divide-stone-100 px-5">
        <SettingToggle id="allow_discount" title="Permitir desconto no PDV" description="Mostra o campo de desconto no carrinho." enabled={disc === "true"} />
        <SettingToggle id="allow_negative_stock" title="Permitir estoque negativo" description="Autoriza vender mesmo sem saldo. Use só se o estoque não for confiável." enabled={neg === "true"} />
      </div>
    </div>
  );
}
