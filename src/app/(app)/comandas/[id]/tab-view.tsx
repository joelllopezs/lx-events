"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2, CreditCard, Landmark, Lock, Minus, Pencil, Plus, Printer, QrCode, Search, Send, Trash2 } from "lucide-react";
import { Modal, toast } from "@/components/ui";
import { cn, brl } from "@/lib/utils";
import { parseDecimal, round } from "@/lib/num";
import { printPage, printReceipt } from "@/lib/print";
import { fmtQty } from "@/lib/receipt-config";
import { addItemAction, cancelTabAction, changeItemAction, closeTabAction, removeItemAction, renameTabAction, sendToKitchenAction } from "../actions";

type Item = { id: string; name: string; unit: string; qty: number; unitPrice: number; total: number; sent: boolean };
type Product = { id: string; name: string; price: number; unit: string; categoryId: string | null };
type Method = "CASH" | "PIX" | "CREDIT" | "DEBIT";
const METHODS: { id: Method; label: string; icon: typeof Banknote }[] = [
  { id: "CASH", label: "Dinheiro", icon: Banknote },
  { id: "PIX", label: "PIX", icon: QrCode },
  { id: "CREDIT", label: "Crédito", icon: CreditCard },
  { id: "DEBIT", label: "Débito", icon: Landmark },
];

export function TabView({ tab, items, sale, products, categories, feePercent, allowDiscount, canRemoveSent, cashOpen }: {
  tab: { id: string; label: string; status: "OPEN" | "CLOSED" | "CANCELED" };
  items: Item[]; sale: { id: string; number: number } | null; products: Product[]; categories: { id: string; name: string }[];
  feePercent: number; allowDiscount: boolean; canRemoveSent: boolean; cashOpen: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [modal, setModal] = useState<"close" | "cancel" | "rename" | null>(null);
  const [done, setDone] = useState<{ id: string; saleNumber: number; total: number; change: number | null } | null>(null);
  const [error, setError] = useState("");
  // fechamento
  const [method, setMethod] = useState<Method | null>(null);
  const [receivedText, setReceivedText] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [withFee, setWithFee] = useState(true);
  const [people, setPeople] = useState(1);
  const [reason, setReason] = useState("");
  const [newLabel, setNewLabel] = useState(tab.label);

  const open = tab.status === "OPEN";
  const subtotal = round(items.reduce((s, i) => s + i.total, 0));
  const unsent = items.filter((i) => !i.sent).length;
  const discount = allowDiscount ? Math.max(0, parseDecimal(discountText || "0") || 0) : 0;
  const fee = withFee && feePercent > 0 ? round(((subtotal - discount) * feePercent) / 100) : 0;
  const total = round(subtotal - discount + fee);
  const received = parseDecimal(receivedText || "0") || 0;
  const discountBad = discount > 0 && discount >= subtotal;
  const canConfirm = open && cashOpen && items.length > 0 && !!method && !discountBad && (method !== "CASH" || received >= total) && !pending;

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => (!cat || p.categoryId === cat) && (!q || p.name.toLowerCase().includes(q)));
  }, [products, search, cat]);

  // Executa uma ação do servidor, mostra o erro como aviso e recarrega os dados
  function run<T>(fn: () => Promise<{ ok: boolean; error?: string; data?: T }>, then?: (d: T | undefined) => void) {
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast(r.error ?? "Erro.", "error");
      then?.(r.data);
      router.refresh();
    });
  }

  const send = () => run(() => sendToKitchenAction(tab.id), (d) => {
    toast("Pedido enviado para a cozinha.");
    if (d) printPage(`/comanda/${tab.id}/imprimir?tipo=cozinha&lote=${d.batch}`);
  });
  const printBill = () => printPage(`/comanda/${tab.id}/imprimir?tipo=conta&n=${people}&taxa=${withFee && feePercent > 0 ? 1 : 0}`);

  function close() {
    if (!canConfirm || !method) return;
    setError("");
    start(async () => {
      const r = await closeTabAction(tab.id, {
        paymentMethod: method,
        amountReceived: method === "CASH" ? received : null,
        discount,
        applyServiceFee: withFee && feePercent > 0,
      });
      if (!r.ok) return setError(r.error);
      setModal(null);
      setDone(r.data!);
      router.refresh();
    });
  }

  return (
    <div className="pb-24 lg:pb-0">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-2xl font-semibold">{tab.label}</h1>
            {open && <button className="rounded-lg p-2 hover:bg-stone-100" aria-label="Renomear comanda" onClick={() => { setNewLabel(tab.label); setError(""); setModal("rename"); }}><Pencil className="h-4 w-4" /></button>}
          </div>
          <p className="text-sm text-stone-500">{open ? "Conta aberta" : tab.status === "CLOSED" ? "Conta fechada" : "Comanda cancelada"}</p>
        </div>
        <p className="text-3xl font-semibold tabular-nums">{brl(subtotal)}</p>
      </div>

      {!open && (
        <div className={cn("mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm", tab.status === "CLOSED" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800")}>
          <span>{tab.status === "CLOSED" ? `Conta fechada${sale ? ` — venda #${String(sale.number).padStart(6, "0")}` : ""}.` : "Esta comanda foi cancelada."}</span>
          {sale && <button className="btn-ghost border border-green-300" onClick={() => printReceipt(sale.id, "recibo")}><Printer className="h-4 w-4" /> Recibo</button>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        {/* ---- Cardápio ---- */}
        {open && (
          <section className="order-2 min-w-0 lg:order-1">
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input className="input pl-9" placeholder="Buscar produto..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar produto" />
            </div>
            {categories.length > 0 && (
              <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
                <button className={cn("shrink-0 rounded-full border px-3 py-1.5 text-sm", !cat ? "border-[#5b3a29] bg-[#5b3a29] text-white" : "border-stone-300 bg-white")} onClick={() => setCat(null)}>Todos</button>
                {categories.map((c) => (
                  <button key={c.id} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-sm", cat === c.id ? "border-[#5b3a29] bg-[#5b3a29] text-white" : "border-stone-300 bg-white")} onClick={() => setCat(c.id)}>{c.name}</button>
                ))}
              </div>
            )}
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4">
              {shown.length === 0 && <li className="col-span-full py-8 text-center text-sm text-stone-500">Nenhum produto encontrado.</li>}
              {shown.map((p) => (
                <li key={p.id}>
                  <button disabled={pending} onClick={() => run(() => addItemAction(tab.id, p.id, 1))} className="card flex min-h-20 w-full flex-col items-start justify-between p-3 text-left transition-shadow active:scale-[.98] hover:shadow-md disabled:opacity-60">
                    <span className="line-clamp-2 text-sm font-medium">{p.name}</span>
                    <span className="text-sm font-semibold tabular-nums text-[#5b3a29]">{brl(p.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ---- Itens da conta ---- */}
        <section className={cn("order-1 min-w-0 lg:order-2", !open && "lg:col-span-2")}>
          <div className="card divide-y divide-stone-100">
            {items.length === 0 && <p className="px-4 py-8 text-center text-sm text-stone-500">Nenhum item ainda.{open && " Toque nos produtos para lançar."}</p>}
            {items.map((i) => {
              const locked = i.sent && !canRemoveSent;
              return (
                <div key={i.id} className="flex items-center gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{i.name}</p>
                    <p className="text-xs text-stone-500">
                      {fmtQty(i.qty)}{i.unit !== "UN" ? ` ${i.unit}` : ""} × {brl(i.unitPrice)}
                      <span className={cn("ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-medium", i.sent ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800")}>{i.sent ? "enviado" : "novo"}</span>
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{brl(i.total)}</span>
                  {open && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button className="rounded-md border border-stone-300 p-2.5 hover:bg-stone-100 disabled:opacity-40" disabled={pending || locked} aria-label={locked ? "Item enviado: só gerente remove" : `Diminuir ${i.name}`} title={locked ? "Item já enviado: só gerente remove" : undefined} onClick={() => run(() => changeItemAction(i.id, -1))}>{locked ? <Lock className="h-4 w-4" /> : <Minus className="h-4 w-4" />}</button>
                      <button className="rounded-md border border-stone-300 p-2.5 hover:bg-stone-100 disabled:opacity-40" disabled={pending} aria-label={`Aumentar ${i.name}`} onClick={() => run(() => changeItemAction(i.id, 1))}><Plus className="h-4 w-4" /></button>
                      <button className="rounded-md p-2.5 text-red-600 hover:bg-red-50 disabled:opacity-40" disabled={pending || locked} aria-label={`Remover ${i.name}`} onClick={() => run(() => removeItemAction(i.id))}><Trash2 className="h-4 w-4" /></button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {open && (
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:mt-3 lg:border-0 lg:bg-transparent lg:p-0">
              <div className="mx-auto grid max-w-6xl grid-cols-[1fr_1fr_auto] gap-2 lg:grid-cols-1">
                <button className="btn-ghost justify-center border border-stone-300" disabled={pending || unsent === 0} onClick={send}><Send className="h-4 w-4" /> Enviar pedido{unsent > 0 ? ` (${unsent})` : ""}</button>
                <button className="btn-primary justify-center" disabled={pending || items.length === 0} onClick={() => { setError(""); setMethod(null); setReceivedText(""); setModal("close"); }}>Fechar conta</button>
                <button className="btn-ghost justify-center border border-stone-300" disabled={items.length === 0} aria-label="Imprimir conferência de conta" title="Imprimir conta para conferência" onClick={printBill}><Printer className="h-4 w-4" /><span className="lg:ml-1 max-lg:sr-only">Conta</span></button>
              </div>
              <button className="mt-2 hidden w-full text-center text-sm text-red-700 underline lg:block" onClick={() => { setError(""); setReason(""); setModal("cancel"); }}>Cancelar comanda</button>
            </div>
          )}
          {open && <button className="mt-3 w-full text-center text-sm text-red-700 underline lg:hidden" onClick={() => { setError(""); setReason(""); setModal("cancel"); }}>Cancelar comanda</button>}
        </section>
      </div>

      {/* ---- Fechar conta ---- */}
      <Modal open={modal === "close"} onClose={() => !pending && setModal(null)} title={`Fechar ${tab.label}`}>
        <div className="space-y-3 text-sm">
          <div className="space-y-1">
            <Line l="Subtotal" v={brl(subtotal)} />
            {allowDiscount && (
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="disc" className="text-stone-500">Desconto (R$)</label>
                <input id="disc" inputMode="decimal" className="input w-28 py-1.5 text-right" value={discountText} onChange={(e) => setDiscountText(e.target.value)} placeholder="0,00" />
              </div>
            )}
            {feePercent > 0 && (
              <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3">
                <span className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#5b3a29]" checked={withFee} onChange={(e) => setWithFee(e.target.checked)} />Taxa de serviço ({feePercent}%)</span>
                <span className="tabular-nums">{brl(withFee ? round(((subtotal - discount) * feePercent) / 100) : 0)}</span>
              </label>
            )}
            <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="tabular-nums">{brl(total)}</span></div>
          </div>
          {discountBad && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">O desconto precisa ser menor que o subtotal.</p>}

          <div className="flex items-center justify-between gap-3 rounded-lg bg-stone-50 px-3 py-2">
            <span>Dividir por</span>
            <div className="flex items-center gap-2">
              <button className="rounded-md border border-stone-300 bg-white p-2" aria-label="Menos pessoas" onClick={() => setPeople((n) => Math.max(1, n - 1))}><Minus className="h-4 w-4" /></button>
              <span className="w-8 text-center font-semibold tabular-nums">{people}</span>
              <button className="rounded-md border border-stone-300 bg-white p-2" aria-label="Mais pessoas" onClick={() => setPeople((n) => Math.min(50, n + 1))}><Plus className="h-4 w-4" /></button>
            </div>
            <span className="tabular-nums text-stone-600">{people > 1 ? `${brl(round(total / people))} cada` : "—"}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {METHODS.map((m) => (
              <button key={m.id} onClick={() => setMethod(m.id)} className={cn("flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2 font-medium", method === m.id ? "border-[#5b3a29] bg-[#5b3a29] text-white" : "border-stone-300 bg-white hover:bg-stone-50")}>
                <m.icon className="h-5 w-5" /> {m.label}
              </button>
            ))}
          </div>
          {method === "CASH" && (
            <div>
              <label className="label" htmlFor="rec">Valor recebido</label>
              <input id="rec" inputMode="decimal" className="input" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} placeholder={brl(total)} autoFocus />
              {received >= total && received > 0 && <p className="mt-1 rounded-lg bg-green-50 px-3 py-2 font-semibold text-green-800">Troco: {brl(round(received - total))}</p>}
              {received > 0 && received < total && <p className="mt-1 text-red-700">Falta {brl(round(total - received))}.</p>}
            </div>
          )}
          {!cashOpen && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">Não há caixa aberto. Abra o caixa em <Link className="underline" href="/pdv">PDV</Link> para fechar a conta.</p>}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn-ghost border border-stone-300" onClick={printBill}><Printer className="h-4 w-4" /> Imprimir conta</button>
            <button className="btn-primary" disabled={!canConfirm} onClick={close}>{pending ? "Fechando..." : "Confirmar pagamento"}</button>
          </div>
        </div>
      </Modal>

      {/* ---- Conta fechada ---- */}
      <Modal open={!!done} onClose={() => router.push("/comandas")} title="Conta fechada">
        {done && (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-green-600" />
            <p className="text-sm text-stone-500">{tab.label} · venda <b className="text-stone-900">#{String(done.saleNumber).padStart(6, "0")}</b></p>
            <p className="text-3xl font-semibold tabular-nums">{brl(done.total)}</p>
            {done.change !== null && done.change > 0 && <p className="rounded-xl bg-green-50 py-3 text-lg font-semibold text-green-800">Troco: {brl(done.change)}</p>}
            <button className="btn-ghost w-full justify-center border border-stone-300" onClick={() => printReceipt(done.id, "recibo")}><Printer className="h-4 w-4" /> Imprimir recibo</button>
            <button className="btn-primary w-full py-3" autoFocus onClick={() => router.push("/comandas")}>Voltar às comandas</button>
          </div>
        )}
      </Modal>

      {/* ---- Cancelar ---- */}
      <Modal open={modal === "cancel"} onClose={() => !pending && setModal(null)} title="Cancelar comanda?">
        <div className="space-y-3 text-sm">
          <p className="text-stone-600">{items.length > 0 ? `A comanda tem ${items.length} ${items.length === 1 ? "item" : "itens"}. Nada será cobrado e o estoque não é alterado (ele só baixa ao fechar a conta).` : "A comanda está vazia e será removida da lista."}</p>
          {items.length > 0 && <div><label className="label" htmlFor="why">Motivo</label><input id="why" className="input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></div>}
          {items.length > 0 && !canRemoveSent && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">Só gerente cancela comanda com itens.</p>}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" disabled={pending} onClick={() => setModal(null)}>Voltar</button>
            <button className="btn bg-red-600 text-white hover:bg-red-700" disabled={pending} onClick={() => start(async () => {
              const r = await cancelTabAction(tab.id, reason);
              if (!r.ok) return setError(r.error);
              toast("Comanda cancelada.");
              router.push("/comandas");
            })}>Cancelar comanda</button>
          </div>
        </div>
      </Modal>

      {/* ---- Renomear ---- */}
      <Modal open={modal === "rename"} onClose={() => !pending && setModal(null)} title="Renomear comanda">
        <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); start(async () => {
          const r = await renameTabAction(tab.id, newLabel);
          if (!r.ok) return setError(r.error);
          setModal(null);
          router.refresh();
        }); }}>
          <input className="input" value={newLabel} maxLength={40} onChange={(e) => setNewLabel(e.target.value)} aria-label="Novo nome" autoFocus />
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setModal(null)}>Cancelar</button>
            <button className="btn-primary" disabled={pending || !newLabel.trim()}>Salvar</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function Line({ l, v }: { l: string; v: string }) {
  return <div className="flex justify-between"><span className="text-stone-500">{l}</span><span className="tabular-nums">{v}</span></div>;
}
