"use client";

/**
 * Imprime o recibo/pedido num iframe invisível: não abre janela (não é barrado por bloqueador de pop-up)
 * e funciona também logo após a venda, sem clique do usuário.
 * Plano B: se o quadro não carregar em 5 s (bloqueado por política do navegador, rede lenta...),
 * abre a página do recibo em outra aba, que imprime sozinha.
 */
export function printReceipt(saleId: string, tipo: "recibo" | "pedido" = "recibo") {
  if (typeof document === "undefined") return;
  const id = encodeURIComponent(saleId);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  frame.src = `/recibo/${id}?tipo=${tipo}&embed=1`;

  let ready = false;
  const cleanup = () => { window.removeEventListener("message", onMsg); clearTimeout(fallback); frame.remove(); };
  const onMsg = (e: MessageEvent) => {
    if (e.origin !== window.location.origin) return;
    if (e.data === "receipt-frame-ready") ready = true;
    if (e.data === "receipt-print-done") cleanup();
  };
  const fallback = setTimeout(() => {
    if (ready) return;
    cleanup();
    window.open(`/recibo/${id}?tipo=${tipo}&auto=1`, "_blank");
  }, 5000);
  window.addEventListener("message", onMsg);
  setTimeout(cleanup, 120_000);
  document.body.appendChild(frame);
}
