"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Modal, toast } from "@/components/ui";
import { saveProductAction } from "./actions";

export type ProductRow = {
  id: string; name: string; sku: string; categoryId: string | null; description: string | null;
  salePrice: string; costPrice: string; minimumStock: string; unit: string; imageUrl: string | null;
};
type Cat = { id: string; name: string };

const fmt = (v?: string) => (v === undefined ? "" : String(Number(v)).replace(".", ","));

export function ProductDialog({ product, categories }: { product?: ProductRow; categories: Cat[] }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setError("");
    start(async () => {
      const r = await saveProductAction({ ...f, id: product?.id });
      if (!r.ok) return setError(r.error);
      toast(product ? "Produto atualizado." : "Produto cadastrado.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      {product ? (
        <button className="btn-ghost px-3 py-1.5" onClick={() => setOpen(true)} aria-label={`Editar ${product.name}`}><Pencil className="h-4 w-4" /></button>
      ) : (
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Novo produto</button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={product ? "Editar produto" : "Novo produto"}>
        <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Nome</label><input name="name" className="input" defaultValue={product?.name} required /></div>
          <div><label className="label">Código / SKU</label><input name="sku" className="input" defaultValue={product?.sku} required /></div>
          <div><label className="label">Categoria</label>
            <select name="categoryId" className="input" defaultValue={product?.categoryId ?? ""}>
              <option value="">Sem categoria</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><label className="label">Preço de venda (R$)</label><input name="salePrice" inputMode="decimal" className="input" defaultValue={fmt(product?.salePrice)} required /></div>
          <div><label className="label">Custo unitário (R$)</label><input name="costPrice" inputMode="decimal" className="input" defaultValue={fmt(product?.costPrice)} /></div>
          {!product && <div><label className="label">Estoque inicial</label><input name="initialStock" inputMode="decimal" className="input" defaultValue="0" /></div>}
          <div><label className="label">Estoque mínimo</label><input name="minimumStock" inputMode="decimal" className="input" defaultValue={fmt(product?.minimumStock) || "0"} /></div>
          <div><label className="label">Unidade</label><input name="unit" className="input" defaultValue={product?.unit ?? "UN"} /></div>
          <div className="sm:col-span-2"><label className="label">Descrição</label><input name="description" className="input" defaultValue={product?.description ?? ""} /></div>
          <div className="sm:col-span-2"><label className="label">Imagem (URL, opcional)</label><input name="imageUrl" className="input" defaultValue={product?.imageUrl ?? ""} placeholder="https://..." /></div>
          {error && <p role="alert" className="rounded-lg sm:col-span-2 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="col-span-2 mt-1 flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancelar</button>
            <button className="btn-primary" disabled={pending}>Salvar produto</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
