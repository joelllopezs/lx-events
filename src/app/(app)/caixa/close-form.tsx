"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal, toast } from "@/components/ui";
import { brl } from "@/lib/utils";
import { parseDecimal, round } from "@/lib/num";
import { closeCashAction } from "./actions";

export function CloseForm({ expected }: { expected: number }) {
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  const n = parseDecimal(counted);
  const valid = counted.trim() !== "" && Number.isFinite(n) && n >= 0;
  const diff = valid ? round(n - expected) : 0;

  function close() {
    setError("");
    start(async () => {
      const r = await closeCashAction(counted, notes);
      if (!r.ok) return setError(r.error);
      toast("Caixa fechado.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="card p-5">
      <h2 className="mb-3 text-lg font-semibold">Fechar caixa</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="counted">Dinheiro contado na gaveta (R$)</label>
          <input id="counted" inputMode="decimal" className="input" value={counted} onChange={(e) => setCounted(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="obs">Observações</label>
          <input id="obs" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      {valid && (
        <p className={`mt-3 text-sm font-medium ${diff === 0 ? "text-green-700" : diff > 0 ? "text-blue-700" : "text-red-700"}`}>
          {diff === 0 ? "Caixa conferido, sem diferença." : diff > 0 ? `Sobra de ${brl(diff)}` : `Falta de ${brl(Math.abs(diff))}`}
        </p>
      )}
      <button className="btn-primary mt-4" disabled={!valid} onClick={() => setOpen(true)}>Fechar caixa</button>

      <Modal open={open} onClose={() => !pending && setOpen(false)} title="Confirmar fechamento?">
        <p className="text-sm text-stone-600">Depois de fechado, o caixa não pode ser reaberto e as vendas dele não poderão mais ser canceladas. Esperado: <b>{brl(expected)}</b> · Contado: <b>{brl(valid ? n : 0)}</b> · Diferença: <b>{brl(diff)}</b>.</p>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-ghost" disabled={pending} onClick={() => setOpen(false)}>Voltar</button>
          <button className="btn-primary" disabled={pending} onClick={close}>Confirmar fechamento</button>
        </div>
      </Modal>
    </div>
  );
}
