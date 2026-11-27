import {
  Coffee, Gift, LayoutDashboard, Package, Boxes, FileUp, ArrowLeftRight,
  Wallet, BarChart3, Users, Settings, Receipt, type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; adminOnly?: boolean; ready: boolean };

// "ready" só vira true quando o módulo estiver funcionando (sem botão morto no menu)
export const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, ready: true },
  { href: "/pdv", label: "PDV / Frente de Caixa", icon: Coffee, ready: true },
  { href: "/vendas", label: "Vendas", icon: Receipt, ready: true },
  { href: "/bonificacoes", label: "Bonificações", icon: Gift, ready: true },
  { href: "/produtos", label: "Produtos", icon: Package, adminOnly: true, ready: true },
  { href: "/estoque", label: "Estoque", icon: Boxes, adminOnly: true, ready: true },
  { href: "/estoque/importar-nfe", label: "Importar NF-e", icon: FileUp, adminOnly: true, ready: false },
  { href: "/movimentacoes", label: "Movimentações", icon: ArrowLeftRight, adminOnly: true, ready: true },
  { href: "/caixa", label: "Controle de Caixa", icon: Wallet, ready: true },
  { href: "/relatorios", label: "Relatórios", icon: BarChart3, adminOnly: true, ready: false },
  { href: "/usuarios", label: "Usuários", icon: Users, adminOnly: true, ready: false },
  { href: "/configuracoes", label: "Configurações", icon: Settings, adminOnly: true, ready: true },
];
