export const PAYMENT_LABELS: Record<string, string> = {
  CASH: "Dinheiro",
  PIX: "PIX",
  CREDIT: "Crédito",
  DEBIT: "Débito",
};

export const fmtDateTime = (d: Date | null | undefined) =>
  d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";

export const saleCode = (n: number) => `#${String(n).padStart(6, "0")}`;

// Brasil (sem horário de verão): UTC-3. Filtros por dia usam o dia local.
export function dayRange(from?: string, to?: string) {
  const ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const start = ok(from) ? new Date(`${from}T00:00:00-03:00`) : undefined;
  let end: Date | undefined;
  if (ok(to)) {
    end = new Date(`${to}T00:00:00-03:00`);
    end.setDate(end.getDate() + 1);
  }
  return { start, end };
}

export const MOVEMENT_LABELS: Record<string, string> = {
  MANUAL_IN: "Entrada manual",
  INVOICE_IN: "Entrada por NF-e",
  SALE_OUT: "Saída por venda",
  BONUS_OUT: "Saída por bonificação",
  TASTING_OUT: "Saída por degustação",
  ADJUSTMENT: "Ajuste",
  SALE_CANCEL: "Estorno de venda",
};

/** Texto da forma de pagamento; venda sem pagamento é bonificação ou degustação (venda inteira). */
export function paymentLabel(method: string | null, items: { isTasting: boolean }[]) {
  if (method) return PAYMENT_LABELS[method];
  return items.length > 0 && items.every((i) => i.isTasting) ? "Sem pagamento (degustação)" : "Sem pagamento (bonificação)";
}
