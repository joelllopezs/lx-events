"use client";

/**
 * Imprime uma página de impressão (recibo, pedido, conta...) num iframe invisível: não abre janela
 * (não é barrado por bloqueador de pop-up) e funciona logo após a ação, sem clique extra.
 * `path` é o caminho com query (ex.: "/recibo/ID?tipo=recibo"); a página precisa aceitar `embed=1` e `auto=1`.
 * Plano B: se o quadro não carregar em 5 s (bloqueado pelo navegador, rede lenta...), abre em outra aba,
 * que imprime sozinha.
 */
export function printPage(path: string) {
  if (typeof document === "undefined") return;
  const join = path.includes("?") ? "&" : "?";
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
  frame.src = `${path}${join}embed=1`;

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
    window.open(`${path}${join}auto=1`, "_blank");
  }, 5000);
  window.addEventListener("message", onMsg);
  setTimeout(cleanup, 120_000);
  document.body.appendChild(frame);
}

export function printReceipt(saleId: string, tipo: "recibo" | "pedido" = "recibo") {
  printPage(`/recibo/${encodeURIComponent(saleId)}?tipo=${tipo}`);
}
