import {
  Coffee, Gift, LayoutDashboard, Package, Boxes, FileUp, ArrowLeftRight,
  Wallet, BarChart3, Users, Settings, Receipt, ClipboardList, ScrollText, type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions";

// perm: permissão necessária para ver o item. "admin" = só administrador (gestão de usuários).
export type NavItem = { href: string; label: string; icon: LucideIcon; perm: Permission | "admin"; ready: boolean };

// "ready" só vira true quando o módulo estiver funcionando (sem botão morto no menu)
export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard", ready: true },
  { href: "/pdv", label: "PDV / Frente de Caixa", icon: Coffee, perm: "pdv", ready: true },
  { href: "/comandas", label: "Comandas / Mesas", icon: ClipboardList, perm: "comandas", ready: true },
  { href: "/vendas", label: "Vendas", icon: Receipt, perm: "vendas", ready: true },
  { href: "/bonificacoes", label: "Bonificações", icon: Gift, perm: "bonificacoes", ready: true },
  { href: "/produtos", label: "Produtos", icon: Package, perm: "produtos", ready: true },
  { href: "/estoque", label: "Estoque", icon: Boxes, perm: "estoque", ready: true },
  { href: "/estoque/importar-nfe", label: "Importar NF-e", icon: FileUp, perm: "estoque", ready: false },
  { href: "/movimentacoes", label: "Movimentações", icon: ArrowLeftRight, perm: "movimentacoes", ready: true },
  { href: "/caixa", label: "Controle de Caixa", icon: Wallet, perm: "caixa", ready: true },
  { href: "/relatorios", label: "Relatórios", icon: BarChart3, perm: "admin", ready: false },
  { href: "/usuarios", label: "Usuários", icon: Users, perm: "admin", ready: true },
  { href: "/auditoria", label: "Auditoria", icon: ScrollText, perm: "admin", ready: true },
  { href: "/configuracoes", label: "Configurações", icon: Settings, perm: "configuracoes", ready: true },
];

/** `tabs`: o recurso de comandas está ligado nas Configurações? (sem isso o item some do menu) */
export function navFor(user: { role: string; permissions: string[]; mustChangePassword?: boolean }, opts: { tabs?: boolean } = {}) {
  if (user.mustChangePassword) return [];
  return NAV.filter((i) => (i.href !== "/comandas" || opts.tabs === true) && i.ready && (i.perm === "admin" ? user.role === "ADMIN" : user.role === "ADMIN" || user.permissions.includes(i.perm)));
}
