// Seguro para cliente e servidor (sem imports de servidor).
export type ReceiptSettings = {
  name: string;
  doc: string;
  address: string;
  phone: string;
  footer: string;
  width: "58" | "80";
  autoPrint: boolean;
  showOperator: boolean;
};

export const RECEIPT_KEYS = {
  name: "receipt_name",
  doc: "receipt_doc",
  address: "receipt_address",
  phone: "receipt_phone",
  footer: "receipt_footer",
  width: "receipt_width",
  autoPrint: "receipt_auto_print",
  showOperator: "receipt_show_operator",
} as const;

export const RECEIPT_DEFAULTS: ReceiptSettings = {
  name: "LX - EVENTS",
  doc: "",
  address: "",
  phone: "",
  footer: "Obrigado e volte sempre!",
  width: "80",
  autoPrint: false,
  showOperator: true,
};

export const RECEIPT_LIMITS = { name: 60, doc: 30, address: 120, phone: 30, footer: 160 } as const;

/** Quantidade sem zeros inúteis: 2 -> "2", 1.5 -> "1,5", 0.125 -> "0,125". */
export function fmtQty(q: number): string {
  return Number(q.toFixed(3)).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}
