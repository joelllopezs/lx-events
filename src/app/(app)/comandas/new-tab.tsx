"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "@/components/ui";
import { openTabAction } from "./actions";

export function NewTab() {
  const [label, setLabel] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await openTabAction(label);
      if (!r.ok) return toast(r.error, "error");
      setLabel("");
      router.push(`/comandas/${r.data!.id}`);
    });
  }
  return (
    <form onSubmit={submit} className="flex gap-2">
      <input className="input min-w-0 flex-1 sm:w-56 sm:flex-none" placeholder="Ex.: Mesa 5, Balcão, João" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} aria-label="Nome da nova comanda" />
      <button className="btn-primary shrink-0" disabled={pending || !label.trim()}><Plus className="h-4 w-4" /> Abrir</button>
    </form>
  );
}
