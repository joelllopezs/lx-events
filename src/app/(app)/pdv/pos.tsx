"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2, CreditCard, Gift, Minus, Plus, Printer, QrCode, Search, ShoppingCart, Trash2, Landmark, Utensils } from "lucide-react";
import { Modal, toast } from "@/components/ui";
import { cn, brl } from "@/lib/utils";
import { parseDecimal, round } from "@/lib/num";
import { printReceipt } from "@/lib/print";
import { createSaleAction, type SaleResult } from "./actions";

export type ProductVM = { id: string; name: string; price: number; stock: number; unit: string; categoryId: string | null; imageUrl: string | null };
type Line = { productId: string; qty: number };
type Method = "CASH" | "PIX" | "CREDIT" | "DEBIT";
// Bonificação e degustação valem para a venda inteira e são escolhidas junto da forma de pagamento
type FreeMode = "BONUS" | "TASTING";
type Choice = Method | FreeMode;

const FREE_MODES: { id: FreeMode; label: string; icon: typeof Gift; hint: string }[] = [
  { id: "BONUS", label: "Bonificar", icon: Gift, hint: "Bonificação: nada a receber; o estoque é baixado e o valor de referência fica fora do faturamento." },
  { id: "TASTING", label: "Degustação", icon: Utensils, hint: "Degustação: nada a receber; o estoque é baixado como degustação e fica fora do faturamento." },
];

const METHODS: { id: Method; label: string; icon: typeof Banknote }[] = [
  { id: "CASH", label: "Dinheiro", icon: Banknote },
  { id: "PIX", label: "PIX", icon: QrCode },
  { id: "CREDIT", label: "Crédito", icon: CreditCard },
  { id: "DEBIT", label: "Débito", icon: Landmark },
];

const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function Pos({ products, categories, allowDiscount, allowNegative, canBonus, autoPrint }: {
  products: ProductVM[]; categories: { id: string; name: string }[]; allowDiscount: boolean; allowNegative: boolean; canBonus: boolean; autoPrint: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [discountText, setDiscountText] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [method, setMethod] = useState<Choice | null>(null);
  const [receivedText, setReceivedText] = useState("");
  const [error, setError] = useState("");
  const [saleKey, setSaleKey] = useState(newKey);
  const [done, setDone] = useState<(SaleResult & { mode: "NORMAL" | FreeMode }) | null>(null);
  const [pending, start] = useTransition();

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => (!cat || p.categoryId === cat) && (!q || p.name.toLowerCase().includes(q)));
  }, [products, search, cat]);

  const qtyOf = (productId: string) => lines.filter((l) => l.productId === productId).reduce((s, l) => s + l.qty, 0);
  const canAdd = (p: ProductVM, extra = 1) => allowNegative || qtyOf(p.id) + extra <= p.stock;

  function add(p: ProductVM) {
    if (!canAdd(p)) return toast(`Sem estoque de ${p.name}.`, "error");
    setLines((ls) => {
      const i = ls.findIndex((l) => l.productId === p.id);
      if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { productId: p.id, qty: 1 }];
    });
  }

  function changeQty(idx: number, delta: number) {
    const l = lines[idx];
    const p = byId.get(l.productId)!;
    if (delta > 0 && !canAdd(p)) return toast(`Estoque máximo de ${p.name} atingido.`, "error");
    setLines((ls) => ls.flatMap((x, k) => (k !== idx ? [x] : x.qty + delta <= 0 ? [] : [{ ...x, qty: x.qty + delta }])));
  }

  const subtotal = round(lines.reduce((s, l) => s + byId.get(l.productId)!.price * l.qty, 0));
  const discountRaw = allowDiscount ? parseDecimal(discountText) : 0;
  const discount = Number.isFinite(discountRaw) ? Math.min(Math.max(discountRaw, 0), subtotal) : 0;
  const freeMode: FreeMode | null = method === "BONUS" || method === "TASTING" ? method : null;
  // Bonificação/degustação: total cobrado é zero e o desconto não se aplica
  const total = freeMode ? 0 : round(subtotal - discount);
  const count = lines.reduce((s, l) => s + l.qty, 0);

  const received = parseDecimal(receivedText);
  const change = method === "CASH" && Number.isFinite(received) ? round(received - total) : 0;
  const needsPayment = total > 0;
  const canConfirm = !pending && (freeMode !== null || !needsPayment || (method !== null && (method !== "CASH" || (Number.isFinite(received) && received >= total))));

  function openPayment() {
    setError("");
    setMethod(null);
    setReceivedText("");
    setCartOpen(false);
    setPayOpen(true);
  }

  function confirm() {
    if (!canConfirm) return;
    setError("");
    start(async () => {
      const r = await createSaleAction({
        idempotencyKey: saleKey,
        items: lines.map((l) => ({ productId: l.productId, quantity: l.qty })),
        saleMode: freeMode ?? "NORMAL",
        discount: freeMode ? 0 : discount,
        paymentMethod: !freeMode && needsPayment ? (method as Method) : null,
        amountReceived: !freeMode && needsPayment && method === "CASH" ? received : null,
      });
      if (!r.ok) return setError(r.error);
      setPayOpen(false);
      setDone({ ...r.data!, mode: freeMode ?? "NORMAL" });
      if (autoPrint && !r.data!.duplicate) printReceipt(r.data!.id, "recibo");
      setLines([]);
      setDiscountText("");
      setSaleKey(newKey());
      router.refresh();
    });
  }

  const cart = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-2 overflow-y-auto">
        {lines.length === 0 && <p className="py-10 text-center text-sm text-stone-500">Toque em um produto para começar a venda.</p>}
        {lines.map((l, idx) => {
          const p = byId.get(l.productId)!;
          return (
            <div key={l.productId} className="rounded-lg border border-stone-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-stone-500">{brl(p.price)} cada</p>
                </div>
                <p className="text-sm font-semibold tabular-nums">{brl(p.price * l.qty)}</p>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button aria-label="Diminuir" className="rounded-md border border-stone-300 p-2.5 hover:bg-stone-100" onClick={() => changeQty(idx, -1)}><Minus className="h-4 w-4" /></button>
                  <span className="w-8 text-center text-sm tabular-nums">{l.qty}</span>
                  <button aria-label="Aumentar" className="rounded-md border border-stone-300 p-2.5 hover:bg-stone-100" onClick={() => changeQty(idx, 1)}><Plus className="h-4 w-4" /></button>
                </div>
                <div className="flex items-center gap-1">
                  <button aria-label="Remover item" className="rounded-md p-2.5 text-red-600 hover:bg-red-50" onClick={() => setLines((ls) => ls.filter((_, k) => k !== idx))}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 space-y-1.5 border-t border-stone-200 pt-3 text-sm">
        <div className="flex justify-between"><span className="text-stone-500">Subtotal</span><span className="tabular-nums">{brl(subtotal)}</span></div>
        {allowDiscount && (
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="disc" className="text-stone-500">Desconto (R$)</label>
            <input id="disc" inputMode="decimal" className="input w-28 py-1.5 text-right" value={discountText} onChange={(e) => setDiscountText(e.target.value)} placeholder="0,00" />
          </div>
        )}
        <div className="flex justify-between pt-1 text-lg font-semibold"><span>Total</span><span className="tabular-nums">{brl(round(subtotal - discount))}</span></div>
        <button className="btn-primary mt-2 w-full py-3 text-base" disabled={lines.length === 0} onClick={openPayment}>Finalizar venda</button>
        {lines.length > 0 && <button className="w-full py-1 text-xs text-stone-500 hover:underline" onClick={() => setLines([])}>Limpar carrinho</button>}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl lg:grid lg:grid-cols-[1fr_22rem] lg:gap-6">
      <section className="pb-28 lg:pb-0">
        <div className="relative mb-3">
          <Search className="absolute left-3 top-3 h-4 w-4 text-stone-400" />
          <input className="input pl-9" placeholder="Buscar produto" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {[{ id: null as string | null, name: "Todos" }, ...categories].map((c) => (
            <button key={c.id ?? "all"} onClick={() => setCat(c.id)} className={cn("shrink-0 rounded-full border px-4 py-1.5 text-sm", cat === c.id ? "border-espresso bg-espresso text-white" : "border-stone-300 bg-white hover:bg-stone-100")}>{c.name}</button>
          ))}
        </div>
        {filtered.length === 0 ? (
          <p className="card p-8 text-center text-sm text-stone-500">{products.length === 0 ? "Nenhum produto ativo. Cadastre produtos em Produtos." : "Nenhum produto encontrado."}</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((p) => {
              const out = !allowNegative && p.stock - qtyOf(p.id) <= 0;
              return (
                <button key={p.id} disabled={out} onClick={() => add(p)} className="card flex flex-col overflow-hidden text-left transition active:scale-[0.98] enabled:hover:border-espresso disabled:opacity-50">
                  {p.imageUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.imageUrl} alt="" className="h-24 w-full object-cover" />}
                  <div className="flex flex-1 flex-col p-3">
                    <p className="text-sm font-medium leading-snug">{p.name}</p>
                    <p className="mt-auto pt-2 text-base font-semibold text-espresso-dark">{brl(p.price)}</p>
                    <p className={cn("text-xs", out ? "text-red-600" : "text-stone-500")}>{out ? "Sem estoque" : `${p.stock - qtyOf(p.id)} ${p.unit} disp.`}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <aside className="card sticky top-8 hidden h-[calc(100dvh-4rem)] p-4 lg:block">{cart}</aside>

      <button onClick={() => setCartOpen(true)} className="btn-primary fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 justify-between py-3.5 shadow-lg lg:hidden">
        <span className="flex items-center gap-2"><ShoppingCart className="h-5 w-5" /> Carrinho ({count})</span>
        <span className="tabular-nums">{brl(round(subtotal - discount))}</span>
      </button>
      <Modal open={cartOpen} onClose={() => setCartOpen(false)} title="Carrinho"><div className="h-[70dvh]">{cart}</div></Modal>

      <Modal open={payOpen} onClose={() => !pending && setPayOpen(false)} title="Finalizar venda">
        <div className="space-y-4">
          <div className="rounded-xl bg-espresso-soft p-4 text-center">
            <p className="text-sm text-stone-600">{freeMode ? (freeMode === "BONUS" ? "Bonificação" : "Degustação") : "Total a pagar"}</p>
            <p className="text-3xl font-semibold tabular-nums text-espresso-dark">{brl(total)}</p>
          </div>

          {!needsPayment && !freeMode && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Venda sem valor a receber. O estoque será baixado normalmente.</p>
          )}
          {(needsPayment || freeMode) && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {METHODS.map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setMethod(id)} className={cn("flex items-center justify-center gap-2 rounded-xl border py-3 text-sm font-medium", method === id ? "border-espresso bg-espresso text-white" : "border-stone-300 hover:bg-stone-100")}>
                    <Icon className="h-5 w-5" /> {label}
                  </button>
                ))}
                {canBonus && FREE_MODES.map(({ id, label, icon: Icon }) => (
                  <button key={id} onClick={() => setMethod(id)} className={cn("flex items-center justify-center gap-2 rounded-xl border py-3 text-sm font-medium", method === id ? "border-amber-600 bg-amber-600 text-white" : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100")}>
                    <Icon className="h-5 w-5" /> {label}
                  </button>
                ))}
              </div>

              {freeMode && (
                <div className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <p>{FREE_MODES.find((m) => m.id === freeMode)!.hint}</p>
                  <p className="font-medium">Valor de referência: {brl(subtotal)}</p>
                </div>
              )}

              {method === "CASH" && (
                <div className="space-y-2">
                  <label className="label" htmlFor="recv">Valor recebido (R$)</label>
                  <input id="recv" autoFocus inputMode="decimal" className="input text-lg" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
                  <div className="flex flex-wrap gap-2">
                    {[total, 10, 20, 50, 100].filter((v, i, a) => v >= total && a.indexOf(v) === i).slice(0, 4).map((v) => (
                      <button key={v} className="rounded-full border border-stone-300 px-3 py-1 text-xs hover:bg-stone-100" onClick={() => setReceivedText(String(v).replace(".", ","))}>{v === total ? "Valor exato" : brl(v)}</button>
                    ))}
                  </div>
                  <div className="space-y-1 rounded-lg border border-stone-200 p-3 text-sm">
                    <div className="flex justify-between"><span className="text-stone-500">Total</span><span className="tabular-nums">{brl(total)}</span></div>
                    <div className="flex justify-between"><span className="text-stone-500">Recebido</span><span className="tabular-nums">{Number.isFinite(received) ? brl(received) : brl(0)}</span></div>
                    <div className={cn("flex justify-between text-base font-semibold", change < 0 ? "text-red-600" : "text-green-700")}>
                      <span>{change < 0 ? "Falta" : "Troco"}</span><span className="tabular-nums">{brl(Math.abs(change))}</span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button className="btn-ghost flex-1" disabled={pending} onClick={() => setPayOpen(false)}>Voltar</button>
            <button className="btn-primary flex-1" disabled={!canConfirm} onClick={confirm}>{pending ? "Registrando..." : "Confirmar venda"}</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!done} onClose={() => setDone(null)} title={done?.mode === "BONUS" ? "Bonificação registrada" : done?.mode === "TASTING" ? "Degustação registrada" : "Venda realizada"}>
        {done && (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-green-600" />
            <p className="text-sm text-stone-500">{done.mode === "BONUS" ? "Bonificação" : done.mode === "TASTING" ? "Degustação" : "Venda"} <b className="text-ink">#{String(done.saleNumber).padStart(6, "0")}</b></p>
            <p className="text-3xl font-semibold tabular-nums">{brl(done.total)}</p>
            {done.change !== null && done.change > 0 && (
              <p className="rounded-xl bg-green-50 py-3 text-lg font-semibold text-green-800">Troco: {brl(done.change)}</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-ghost justify-center border border-stone-300" onClick={() => printReceipt(done.id, "recibo")}><Printer className="h-4 w-4" /> Recibo</button>
              <button className="btn-ghost justify-center border border-stone-300" onClick={() => printReceipt(done.id, "pedido")}><Printer className="h-4 w-4" /> Pedido</button>
            </div>
            <button className="btn-primary w-full py-3" autoFocus onClick={() => setDone(null)}>Nova venda</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
