import { notFound } from "next/navigation";
import { getSession, requireUser } from "@/lib/auth";
import { fmtDateTime } from "@/lib/labels";
import { first } from "@/lib/params";
import { fmtQty } from "@/lib/receipt-config";
import { receiptCss } from "@/lib/receipt-css";
import { getReceiptSettings } from "@/lib/receipt";
import { assertTabsAccess, feeFor, loadTabDetail, mergeItems } from "@/lib/tabs";
import { brl } from "@/lib/utils";
import { round } from "@/lib/num";
import { PrintControls } from "../../../recibo/[id]/controls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Comanda", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;

export default async function TabPrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  await requireUser();
  const user = (await getSession())!;
  let settings;
  try { settings = await assertTabsAccess(user); } catch { notFound(); }
  const { id } = await params;
  const sp = await searchParams;
  const detail = await loadTabDetail(id);
  if (!detail) notFound();

  const rs = await getReceiptSettings();
  const tipo = first(sp.tipo) === "conta" ? "conta" : "cozinha";
  const w = first(sp.w) === "58" ? "58" : first(sp.w) === "80" ? "80" : rs.width;
  const embed = first(sp.embed) === "1";
  const auto = first(sp.auto) === "1";
  const lote = first(sp.lote);
  const people = Math.min(Math.max(Math.floor(Number(first(sp.n))) || 1, 1), 50);
  const withFee = first(sp.taxa) !== "0" && settings.feePercent > 0;
  const { tab, items } = detail;
  const base = `/comanda/${id}/imprimir?tipo=${tipo}${lote ? `&lote=${encodeURIComponent(lote)}` : ""}${tipo === "conta" ? `&n=${people}&taxa=${withFee ? 1 : 0}` : ""}`;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: receiptCss({ w, embed }) }} />
      <PrintControls id={id} tipo="recibo" width={w} embed={embed} auto={auto} base={base} />
      <div className="paper">
        {tipo === "cozinha" ? <Kitchen label={tab.label} items={items.filter((i) => i.sent && (!lote || i.sentBatch === lote))} /> : <Bill label={tab.label} rs={rs} items={items} percent={withFee ? settings.feePercent : 0} people={people} status={tab.status} />}
      </div>
    </>
  );
}

function Kitchen({ label, items }: { label: string; items: Awaited<ReturnType<typeof loadTabDetail>> extends infer T ? (T extends { items: infer I } ? I : never) : never }) {
  return (
    <>
      <div className="center bold">PEDIDO</div>
      <div className="center bold huge">{label}</div>
      <div className="center">{fmtDateTime(new Date())}</div>
      <div className="sep" />
      {items.length === 0 && <div className="center">Sem itens neste envio.</div>}
      {items.map((it) => (
        <div key={it.id} className="bold big item-name" style={{ marginBottom: 4 }}>
          {fmtQty(it.qty)}{it.unit !== "UN" ? ` ${it.unit}` : ""} x {it.name}
        </div>
      ))}
      <div className="sep" />
      <div className="center" style={{ fontSize: "0.85em" }}>Não é documento fiscal</div>
    </>
  );
}

function Bill({ label, rs, items, percent, people, status }: { label: string; rs: Awaited<ReturnType<typeof getReceiptSettings>>; items: Parameters<typeof mergeItems<{ productId: string; qty: number; unitPrice: number; name: string; unit: string }>>[0]; percent: number; people: number; status: string }) {
  const merged = mergeItems(items);
  const subtotal = round(merged.reduce((s, i) => s + i.qty * i.unitPrice, 0));
  const fee = feeFor(subtotal, 0, percent);
  const total = round(subtotal + fee);
  return (
    <>
      <div className="center">
        <div className="bold big">{rs.name}</div>
        {rs.doc && <div>{rs.doc}</div>}
        {rs.address && <div>{rs.address}</div>}
      </div>
      <div className="sep" />
      <div className="center bold">CONFERÊNCIA DE CONTA</div>
      <div className="center" style={{ fontSize: "0.85em" }}>Não é documento fiscal</div>
      <div className="sep" />
      <div className="row"><span className="bold">{label}</span><span>{fmtDateTime(new Date())}</span></div>
      {status !== "OPEN" && <div className="box">*** {status === "CLOSED" ? "CONTA FECHADA" : "COMANDA CANCELADA"} ***</div>}
      <div className="sep" />
      {merged.map((it, i) => (
        <div key={i} style={{ marginBottom: 3 }}>
          <div className="item-name">{it.name}</div>
          <div className="row"><span>{fmtQty(it.qty)}{it.unit !== "UN" ? ` ${it.unit}` : ""} x {brl(it.unitPrice)}</span><span>{brl(round(it.qty * it.unitPrice))}</span></div>
        </div>
      ))}
      <div className="sep" />
      {fee > 0 && (<>
        <div className="row"><span>Subtotal</span><span>{brl(subtotal)}</span></div>
        <div className="row"><span>Taxa de serviço ({percent}%)</span><span>{brl(fee)}</span></div>
      </>)}
      <div className="row bold big"><span>TOTAL</span><span>{brl(total)}</span></div>
      {people > 1 && (<>
        <div className="sep" />
        <div className="row"><span>Dividido por {people}</span><span>{brl(round(total / people))}</span></div>
      </>)}
      {rs.footer && (<><div className="sep" /><div className="center">{rs.footer}</div></>)}
    </>
  );
}
