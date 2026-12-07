import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { fmtDateTime, saleCode } from "@/lib/labels";
import { can } from "@/lib/permissions";
import { first } from "@/lib/params";
import { fmtQty } from "@/lib/receipt-config";
import { getReceiptSettings, loadReceiptSale, sampleSale, type ReceiptSale } from "@/lib/receipt";
import { brl } from "@/lib/utils";
import { receiptCss } from "@/lib/receipt-css";
import { PrintControls } from "./controls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recibo", robots: { index: false } };

type SP = Record<string, string | string[] | undefined>;

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const settings = await getReceiptSettings();

  let sale: ReceiptSale | null;
  if (id === "teste") {
    if (!can(user, "configuracoes")) notFound();
    sale = sampleSale(user.name);
  } else {
    sale = await loadReceiptSale(user, id);
  }
  if (!sale) notFound(); // mesma resposta para "não existe" e "não é sua": não revela nada

  const tipo = first(sp.tipo) === "pedido" ? "pedido" : "recibo";
  const w = first(sp.w) === "58" ? "58" : first(sp.w) === "80" ? "80" : settings.width;
  const embed = first(sp.embed) === "1";
  const auto = first(sp.auto) === "1";

  const css = receiptCss({ w, embed });

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <PrintControls id={id} tipo={tipo} width={w} embed={embed} auto={auto} />
      <div className="paper">{tipo === "pedido" ? <Order sale={sale} /> : <Receipt sale={sale} s={settings} />}</div>
    </>
  );
}

function Receipt({ sale, s }: { sale: ReceiptSale; s: Awaited<ReturnType<typeof getReceiptSettings>> }) {
  const canceled = sale.status === "CANCELED";
  return (
    <>
      <div className="center">
        <div className="bold big">{s.name}</div>
        {s.doc && <div>{s.doc}</div>}
        {s.address && <div>{s.address}</div>}
        {s.phone && <div>Tel.: {s.phone}</div>}
      </div>
      <div className="sep" />
      <div className="center bold">CUPOM NÃO FISCAL</div>
      <div className="center" style={{ fontSize: "0.85em" }}>Não é documento fiscal</div>
      {canceled && <div className="box">*** VENDA CANCELADA ***</div>}
      <div className="sep" />
      <div className="row"><span>Venda {saleCode(sale.number)}</span><span>{fmtDateTime(sale.createdAt)}</span></div>
      {sale.tabLabel && <div>Comanda: {sale.tabLabel}</div>}
      {s.showOperator && <div>Atendente: {sale.operator}</div>}
      <div className="sep" />
      {sale.items.map((it, i) => (
        <div key={i} style={{ marginBottom: 3 }}>
          <div className="item-name">{it.name}</div>
          <div className="row">
            <span>
              {fmtQty(it.qty)}{it.unit !== "UN" ? ` ${it.unit}` : ""} x {brl(it.unitPrice)}
              {it.kind === "BONUS" && <> <span className="tag">BONIFICAÇÃO</span></>}
              {it.kind === "TASTING" && <> <span className="tag">DEGUSTAÇÃO</span></>}
            </span>
            <span>{brl(it.total)}</span>
          </div>
        </div>
      ))}
      <div className="sep" />
      {(sale.discount > 0 || sale.serviceFee > 0) && <div className="row"><span>Subtotal</span><span>{brl(sale.subtotal)}</span></div>}
      {sale.discount > 0 && <div className="row"><span>Desconto</span><span>-{brl(sale.discount)}</span></div>}
      {sale.serviceFee > 0 && <div className="row"><span>Taxa de serviço</span><span>{brl(sale.serviceFee)}</span></div>}
      <div className="row bold big"><span>TOTAL</span><span>{brl(sale.total)}</span></div>
      <div className="sep" />
      <div className="row"><span>Pagamento</span><span>{sale.methodLabel}</span></div>
      {sale.method === "CASH" && sale.received !== null && (<>
        <div className="row"><span>Recebido</span><span>{brl(sale.received)}</span></div>
        <div className="row"><span>Troco</span><span>{brl(sale.change ?? 0)}</span></div>
      </>)}
      {canceled && (<>
        <div className="sep" />
        <div>Cancelada em {fmtDateTime(sale.canceledAt)}</div>
        {sale.cancelReason && <div>Motivo: {sale.cancelReason}</div>}
      </>)}
      {s.footer && (<><div className="sep" /><div className="center">{s.footer}</div></>)}
    </>
  );
}

function Order({ sale }: { sale: ReceiptSale }) {
  const canceled = sale.status === "CANCELED";
  return (
    <>
      <div className="center bold">PEDIDO</div>
      <div className="center bold huge">{sale.tabLabel ?? saleCode(sale.number)}</div>
      {sale.tabLabel && <div className="center">{saleCode(sale.number)}</div>}
      <div className="center">{fmtDateTime(sale.createdAt)}</div>
      {canceled && <div className="box">*** CANCELADO ***</div>}
      <div className="sep" />
      {sale.items.map((it, i) => (
        <div key={i} className="bold big item-name" style={{ marginBottom: 4 }}>
          {fmtQty(it.qty)}{it.unit !== "UN" ? ` ${it.unit}` : ""} x {it.name}
          {it.kind === "BONUS" && <> <span className="tag">BONIF.</span></>}
          {it.kind === "TASTING" && <> <span className="tag">DEGUST.</span></>}
        </div>
      ))}
      <div className="sep" />
      <div className="center" style={{ fontSize: "0.85em" }}>Não é documento fiscal</div>
    </>
  );
}
