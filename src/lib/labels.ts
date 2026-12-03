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
  // Aceita só datas reais (rejeita 2026-13-45 e 2026-02-31): data inválida derrubaria a página.
  // 00:00 de Brasília (UTC-3) = 03:00 UTC; a volta para "AAAA-MM-DD" confirma que o dia existe.
  const day = (s?: string): Date | undefined => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
    const d = new Date(`${s}T03:00:00Z`);
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? undefined : d;
  };
  const start = day(from);
  const endDay = day(to);
  const end = endDay ? new Date(endDay.getTime() + 24 * 3600_000) : undefined;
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
