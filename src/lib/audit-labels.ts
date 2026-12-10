// Textos da tela de Auditoria. Seguro para cliente e servidor.
import { brl } from "./utils";

export type AuditLevel = "normal" | "attention" | "critical";
type Def = { label: string; group: string; level: AuditLevel };

export const AUDIT_ACTIONS: Record<string, Def> = {
  LOGIN: { label: "Entrou no sistema", group: "Acesso", level: "normal" },
  LOGIN_FAILED: { label: "Falha de login", group: "Acesso", level: "attention" },
  LOGIN_UNLOCK: { label: "Desbloqueou login", group: "Acesso", level: "critical" },
  PASSWORD_CHANGE: { label: "Trocou a própria senha", group: "Acesso", level: "normal" },
  PASSWORD_FAILED: { label: "Errou a senha atual ao trocar", group: "Acesso", level: "attention" },
  PASSWORD_RESET_CLI: { label: "Senha redefinida por linha de comando", group: "Acesso", level: "critical" },
  USER_CREATE: { label: "Criou usuário", group: "Usuários", level: "attention" },
  USER_UPDATE: { label: "Alterou usuário", group: "Usuários", level: "attention" },
  USER_PASSWORD_RESET: { label: "Redefiniu senha de usuário", group: "Usuários", level: "critical" },
  SALE_CREATE: { label: "Venda", group: "Vendas e caixa", level: "normal" },
  SALE_CANCEL: { label: "Cancelou venda", group: "Vendas e caixa", level: "critical" },
  CASH_OPEN: { label: "Abriu o caixa", group: "Vendas e caixa", level: "normal" },
  CASH_CLOSE: { label: "Fechou o caixa", group: "Vendas e caixa", level: "attention" },
  TAB_OPEN: { label: "Abriu comanda", group: "Comandas", level: "normal" },
  TAB_RENAME: { label: "Renomeou comanda", group: "Comandas", level: "normal" },
  TAB_SEND: { label: "Enviou pedido à cozinha", group: "Comandas", level: "normal" },
  TAB_ITEM_REMOVE: { label: "Removeu item já enviado", group: "Comandas", level: "critical" },
  TAB_CLOSE: { label: "Fechou conta da comanda", group: "Comandas", level: "normal" },
  TAB_CANCEL: { label: "Cancelou comanda", group: "Comandas", level: "critical" },
  PRODUCT_CREATE: { label: "Criou produto", group: "Produtos e estoque", level: "normal" },
  PRODUCT_UPDATE: { label: "Alterou produto", group: "Produtos e estoque", level: "attention" },
  PRODUCT_ACTIVATE: { label: "Ativou produto", group: "Produtos e estoque", level: "normal" },
  PRODUCT_DEACTIVATE: { label: "Desativou produto", group: "Produtos e estoque", level: "attention" },
  CATEGORY_CREATE: { label: "Criou categoria", group: "Produtos e estoque", level: "normal" },
  CATEGORY_TOGGLE: { label: "Ativou/desativou categoria", group: "Produtos e estoque", level: "normal" },
  STOCK_ENTRY: { label: "Entrada de estoque", group: "Produtos e estoque", level: "normal" },
  STOCK_ADJUST: { label: "Ajuste de estoque", group: "Produtos e estoque", level: "critical" },
  SETTING_CHANGE: { label: "Alterou configuração", group: "Sistema", level: "attention" },
  REPORT_EXPORT: { label: "Exportou relatório", group: "Sistema", level: "attention" },
};

export const AUDIT_GROUPS = [...new Set(Object.values(AUDIT_ACTIONS).map((d) => d.group))];

type D = Record<string, unknown>;
const asD = (v: unknown): D => (v && typeof v === "object" && !Array.isArray(v) ? (v as D) : {});
const num = (v: unknown) => (typeof v === "number" ? v : Number(v));
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const METHOD: Record<string, string> = { CASH: "dinheiro", PIX: "PIX", CREDIT: "crédito", DEBIT: "débito" };

/** Frase curta e legível para a linha de auditoria. */
export function describeAudit(action: string, entityId: string | null, details: unknown): string {
  const d = asD(details);
  switch (action) {
    case "SALE_CREATE": {
      const mode = d.mode === "BONUS" ? " (bonificação)" : d.mode === "TASTING" ? " (degustação)" : "";
      const fee = num(d.serviceFee) > 0 ? ` + taxa ${brl(num(d.serviceFee))}` : "";
      return `Venda #${str(d.number).padStart(6, "0")}${mode} — ${brl(num(d.total))}${fee}${d.method ? ` em ${METHOD[str(d.method)] ?? str(d.method)}` : ""}${d.tabId ? " (comanda)" : ""}`;
    }
    case "SALE_CANCEL":
      return `Venda #${str(d.number).padStart(6, "0")} cancelada${d.reason ? `. Motivo: ${str(d.reason)}` : ""}`;
    case "LOGIN_FAILED":
      return `Usuário tentado: "${str(entityId)}"${d.ip ? ` (IP ${str(d.ip)})` : ""}`;
    case "LOGIN_UNLOCK":
      return `Login de "${str(entityId)}" liberado${d.by === "linha-de-comando" ? " pela linha de comando" : ""}`;
    case "PASSWORD_RESET_CLI":
      return `Senha temporária gerada para "${str(d.username)}"${d.reactivated ? " (usuário reativado)" : ""}`;
    case "USER_CREATE":
      return `Usuário "${str(d.username)}" (${str(d.role)})`;
    case "USER_UPDATE":
      return `Perfil ${str(d.role)}, ${d.active ? "ativo" : "inativo"}${d.passwordChanged ? ", senha alterada" : ""}`;
    case "USER_PASSWORD_RESET":
      return `Senha temporária gerada para "${str(d.username)}"`;
    case "PASSWORD_CHANGE":
      return d.forced ? "Trocou a senha temporária" : "Alterou a senha";
    case "CASH_OPEN":
      return `Valor inicial ${brl(num(d.amount))}`;
    case "CASH_CLOSE": {
      const diff = num(d.difference);
      return `Esperado ${brl(num(d.expected))}, contado ${brl(num(d.counted))}${diff !== 0 ? ` — diferença ${brl(diff)}` : " — confere"}`;
    }
    case "TAB_OPEN": case "TAB_RENAME":
      return `Comanda "${str(d.label)}"`;
    case "TAB_SEND":
      return `${str(d.items)} item(ns) enviado(s)`;
    case "TAB_ITEM_REMOVE":
      return `Removeu ${str(d.removed)} unidade(s) de item já enviado`;
    case "TAB_CLOSE":
      return `Conta fechada — ${brl(num(d.total))}`;
    case "TAB_CANCEL":
      return `${num(d.items) > 0 ? `${str(d.items)} item(ns) descartado(s)` : "Comanda vazia"}${d.reason ? `. Motivo: ${str(d.reason)}` : ""}`;
    case "PRODUCT_CREATE":
      return `Produto "${str(d.name)}"`;
    case "STOCK_ENTRY":
      return `Entrada de ${str(d.qty)} unidade(s)`;
    case "STOCK_ADJUST":
      return `Saldo ajustado para ${str(d.target)}`;
    case "SETTING_CHANGE":
      return `${str(entityId)}${d.value !== undefined ? ` = ${str(d.value)}` : ""}${d.width ? ` (papel ${str(d.width)} mm)` : ""}`;
    case "REPORT_EXPORT":
      return `${str(entityId)} (${str(d.formato)}, ${str(d.linhas)} linhas)`;
    default: {
      const parts = Object.entries(d).filter(([, v]) => typeof v !== "object").slice(0, 4).map(([k, v]) => `${k}: ${str(v).slice(0, 40)}`);
      return parts.join(" · ");
    }
  }
}
