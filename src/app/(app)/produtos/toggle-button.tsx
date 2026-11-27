"use client";

import { useRouter } from "next/navigation";
import { ConfirmButton, toast } from "@/components/ui";
import { toggleProductAction } from "./actions";

export function ToggleProductButton({ id, name, active }: { id: string; name: string; active: boolean }) {
  const router = useRouter();
  return (
    <ConfirmButton
      className="btn-ghost px-3 py-1.5"
      label={active ? "Desativar" : "Ativar"}
      title={active ? "Desativar produto?" : "Ativar produto?"}
      message={active ? `"${name}" deixará de aparecer no PDV. O histórico é mantido.` : `"${name}" voltará a ser vendido no PDV.`}
      onConfirm={async () => {
        const r = await toggleProductAction(id, !active);
        if (!r.ok) return toast(r.error, "error");
        toast(active ? "Produto desativado." : "Produto ativado.");
        router.refresh();
      }}
    />
  );
}
