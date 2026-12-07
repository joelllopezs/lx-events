/** CSS de impressão térmica compartilhado (recibo, pedido, conta de comanda). */
export function receiptCss({ w, embed }: { w: "58" | "80"; embed: boolean }) {
  const content = w === "58" ? 48 : 72;
  const fs = w === "58" ? 11 : 12;
  return `
    @page { size: ${w}mm auto; margin: 0; }
    html, body { margin: 0; background: ${embed ? "#fff" : "#e7e5e4"}; }
    .paper { width: ${content}mm; margin: 0 auto; background: #fff; color: #000; padding: 3mm 2mm 6mm;
      font-family: ui-monospace, "Courier New", monospace; font-size: ${fs}px; line-height: 1.35; box-sizing: content-box; }
    .paper * { box-sizing: border-box; }
    .center { text-align: center; } .bold { font-weight: 700; }
    .row { display: flex; justify-content: space-between; gap: 6px; }
    .row > span:last-child { text-align: right; white-space: nowrap; }
    .sep { border-top: 1px dashed #000; margin: 5px 0; }
    .big { font-size: ${fs + 6}px; } .huge { font-size: ${fs + 14}px; }
    .tag { border: 1px solid #000; padding: 0 3px; font-size: ${fs - 2}px; }
    .box { border: 2px solid #000; text-align: center; padding: 3px; margin: 5px 0; font-weight: 700; }
    .item-name { word-break: break-word; }
    @media screen { .paper { margin-top: ${embed ? 0 : 8}px; box-shadow: 0 2px 12px rgba(0,0,0,.18); } }
    @media print { html, body { background: #fff !important; } .no-print { display: none !important; } .paper { box-shadow: none; margin: 0; } }
`;
}
