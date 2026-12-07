"use client";

import Link from "next/link";
import { useEffect } from "react";

/** `base`: caminho+query fixa (ex.: "/comanda/ID/imprimir?tipo=conta"); com ele só a largura é alternável. */
export function PrintControls({ id, tipo, width, embed, auto, base }: { id: string; tipo: "recibo" | "pedido"; width: "58" | "80"; embed: boolean; auto: boolean; base?: string }) {
  useEffect(() => {
    if (!embed && !auto) return;
    if (embed) window.parent.postMessage("receipt-frame-ready", window.location.origin);
    const onAfter = () => { if (embed) window.parent.postMessage("receipt-print-done", window.location.origin); };
    window.addEventListener("afterprint", onAfter);
    // pequena espera para a página terminar de pintar antes de abrir a impressão
    const t = setTimeout(() => window.print(), 250);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", onAfter); };
  }, [embed, auto]);

  if (embed) return null;
  const href = (t: string, w: string) => (base ? `${base}${base.includes("?") ? "&" : "?"}w=${w}` : `/recibo/${id}?tipo=${t}&w=${w}`);
  const pill = (on: boolean) => `rounded-lg border px-3 py-2 text-sm ${on ? "border-[#5b3a29] bg-[#5b3a29] text-white" : "border-stone-300 bg-white"}`;
  return (
    <div className="no-print mx-auto mb-4 flex max-w-md flex-wrap items-center justify-center gap-2 px-3 pt-4">
      <button className="rounded-lg bg-[#5b3a29] px-5 py-2 text-sm font-medium text-white" onClick={() => window.print()}>Imprimir</button>
      {!base && (<>
        <Link className={pill(tipo === "recibo")} href={href("recibo", width)} replace>Recibo</Link>
        <Link className={pill(tipo === "pedido")} href={href("pedido", width)} replace>Pedido</Link>
        <span className="mx-1 text-stone-300">|</span>
      </>)}
      <Link className={pill(width === "58")} href={href(tipo, "58")} replace>58 mm</Link>
      <Link className={pill(width === "80")} href={href(tipo, "80")} replace>80 mm</Link>
      <button className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>Voltar</button>
    </div>
  );
}
