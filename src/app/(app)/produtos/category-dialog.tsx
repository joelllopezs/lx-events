"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tags } from "lucide-react";
import { Modal, toast } from "@/components/ui";
import { createCategoryAction, toggleCategoryAction } from "./actions";

type Cat = { id: string; name: string; active: boolean };

export function CategoryDialog({ categories }: { categories: Cat[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast(r.error ?? "Erro.", "error");
      toast(okMsg);
      router.refresh();
    });

  return (
    <>
      <button className="btn-ghost" onClick={() => setOpen(true)}><Tags className="h-4 w-4" /> Categorias</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Categorias">
        <form
          className="mb-4 flex gap-2"
          onSubmit={(e) => { e.preventDefault(); run(() => createCategoryAction(name), "Categoria criada."); setName(""); }}
        >
          <input className="input" placeholder="Nova categoria" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary" disabled={pending}>Adicionar</button>
        </form>
        <ul className="divide-y divide-stone-100">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between py-2.5 text-sm">
              <span className={c.active ? "" : "text-stone-400 line-through"}>{c.name}</span>
              <button className="text-sm text-espresso hover:underline" disabled={pending} onClick={() => run(() => toggleCategoryAction(c.id, !c.active), c.active ? "Categoria desativada." : "Categoria ativada.")}>
                {c.active ? "Desativar" : "Ativar"}
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
