// Seguro para o Edge e para componentes de cliente: sem imports de servidor.

export type Role = "ADMIN" | "MANAGER" | "OPERATOR";

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrador",
  MANAGER: "Gerente",
  OPERATOR: "Operador",
};

/** Cada permissão libera uma tela (módulo) ou uma ação específica. */
export const PERMISSIONS = [
  // Telas
  { key: "dashboard", label: "Dashboard", group: "Telas" },
  { key: "pdv", label: "PDV / Frente de caixa", group: "Telas" },
  { key: "vendas", label: "Vendas", group: "Telas" },
  { key: "bonificacoes", label: "Bonificações", group: "Telas" },
  { key: "comandas", label: "Comandas / mesas", group: "Telas" },
  { key: "caixa", label: "Controle de caixa", group: "Telas" },
  { key: "produtos", label: "Produtos", group: "Telas" },
  { key: "estoque", label: "Estoque", group: "Telas" },
  { key: "movimentacoes", label: "Movimentações", group: "Telas" },
  { key: "configuracoes", label: "Configurações", group: "Telas" },
  // Ações e alcance dos dados
  { key: "ver_todas_vendas", label: "Ver vendas e números de todos os usuários", group: "Dados e ações" },
  { key: "ver_custos", label: "Ver custo, lucro e ranking no dashboard", group: "Dados e ações" },
  { key: "cancelar_vendas", label: "Cancelar vendas", group: "Dados e ações" },
  { key: "remover_itens_comanda", label: "Remover itens e cancelar comandas", group: "Dados e ações" },
  { key: "dar_bonificacao", label: "Registrar bonificação e degustação no PDV", group: "Dados e ações" },
] as const;

export type Permission = (typeof PERMISSIONS)[number]["key"];
const ALL = PERMISSIONS.map((p) => p.key) as Permission[];

/** Padrão de cada perfil quando o usuário não tem permissões personalizadas. */
export const ROLE_DEFAULTS: Record<Role, Permission[]> = {
  ADMIN: ALL,
  MANAGER: ALL.filter((k) => k !== "configuracoes"),
  OPERATOR: ["dashboard", "pdv", "vendas", "bonificacoes", "caixa", "comandas"],
};

export function isPermission(k: string): k is Permission {
  return (ALL as string[]).includes(k);
}

/** Administrador sempre tem tudo (e é o único que gerencia usuários). */
export function effectivePermissions(role: Role, custom?: string[] | null, canGiveBonus = false): Permission[] {
  if (role === "ADMIN") return ALL;
  const base = custom ? custom.filter(isPermission) : [...ROLE_DEFAULTS[role]];
  // Compatibilidade: a coluna antiga can_give_bonus continua valendo para quem não tem lista personalizada
  if (!custom && canGiveBonus && !base.includes("dar_bonificacao")) base.push("dar_bonificacao");
  return base;
}

export function can(user: { role: Role; permissions: string[]; mustChangePassword?: boolean }, perm: Permission): boolean {
  if (user.mustChangePassword) return false; // senha temporária: nada funciona até trocar a senha
  return user.role === "ADMIN" || user.permissions.includes(perm);
}
