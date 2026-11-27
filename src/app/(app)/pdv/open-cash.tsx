"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { toast } from "@/components/ui";
import { openCashAction } from "./actions";

export function OpenCash() {
  const [amount, setAmount] = useState("0");
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <div className="mx-auto mt-10 max-w-sm">
      <div className="card p-6">
        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-espresso-soft text-espresso"><Wallet className="h-6 w-6" /></span>
        <h1 className="text-xl font-semibold">Abrir caixa</h1>
        <p className="mb-4 mt-1 text-sm text-stone-500">Informe o dinheiro que já está na gaveta para começar a vender.</p>
        <label className="label" htmlFor="opening">Valor inicial em dinheiro (R$)</label>
        <input id="opening" className="input mb-4" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button
          className="btn-primary w-full"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await openCashAction(amount);
              if (!r.ok) return toast(r.error, "error");
              toast("Caixa aberto.");
              router.refresh();
            })
          }
        >
          Abrir caixa
        </button>
      </div>
    </div>
  );
}
