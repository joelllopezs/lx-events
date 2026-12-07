"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui";
import { parseDecimal } from "@/lib/num";
import { saveServiceFeeAction } from "./actions";

export function ServiceFeeForm({ initial }: { initial: number }) {
  const [text, setText] = useState(String(initial).replace(".", ","));
  const [pending, start] = useTransition();
  const router = useRouter();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await saveServiceFeeAction(parseDecimal(text || "0"));
      if (!r.ok) return toast(r.error, "error");
      toast("Taxa de serviço salva.");
      router.refresh();
    });
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3 py-4">
      <div className="min-w-0 flex-1">
        <label className="label" htmlFor="fee">Taxa de serviço nas comandas (%)</label>
        <input id="fee" inputMode="decimal" className="input max-w-32" value={text} onChange={(e) => setText(e.target.value)} />
        <p className="mt-1 text-sm text-stone-500">0 = sem taxa. Ao fechar a conta, o atendente pode tirar a taxa se o cliente não quiser pagar. Máximo 30%.</p>
      </div>
      <button className="btn-primary" disabled={pending}>{pending ? "Salvando..." : "Salvar"}</button>
    </form>
  );
}
