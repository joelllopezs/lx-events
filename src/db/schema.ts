import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/* ---------- Enums ---------- */
export const tabStatusEnum = pgEnum("tab_status", ["OPEN", "CLOSED", "CANCELED"]);
export const roleEnum = pgEnum("role", ["ADMIN", "MANAGER", "OPERATOR"]);
export const paymentMethodEnum = pgEnum("payment_method", ["CASH", "PIX", "CREDIT", "DEBIT"]);
export const saleStatusEnum = pgEnum("sale_status", ["COMPLETED", "CANCELED"]);
export const movementTypeEnum = pgEnum("movement_type", [
  "MANUAL_IN",
  "INVOICE_IN",
  "SALE_OUT",
  "BONUS_OUT",
  "TASTING_OUT",
  "ADJUSTMENT",
  "SALE_CANCEL",
]);
export const cashStatusEnum = pgEnum("cash_status", ["OPEN", "CLOSED"]);

/* ---------- Usuários ---------- */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull(),
    username: varchar("username", { length: 60 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    role: roleEnum("role").notNull().default("OPERATOR"),
    canGiveBonus: boolean("can_give_bonus").notNull().default(false),
    // null = usa o padrão do perfil; lista = permissões personalizadas (ver src/lib/permissions.ts)
    permissions: jsonb("permissions").$type<string[] | null>(),
    // Senha definida por um administrador (temporária): o usuário precisa trocá-la no primeiro acesso
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    // Sessões emitidas antes deste instante deixam de valer (troca/redefinição de senha derruba tudo)
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_username_uq").on(t.username)],
);

/* ---------- Categorias e produtos ---------- */
export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 80 }).notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("categories_name_uq").on(t.name)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 160 }).notNull(),
    sku: varchar("sku", { length: 60 }).notNull(),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    description: text("description"),
    salePrice: numeric("sale_price", { precision: 12, scale: 2 }).notNull().default("0"),
    costPrice: numeric("cost_price", { precision: 12, scale: 4 }).notNull().default("0"),
    stockQuantity: numeric("stock_quantity", { precision: 14, scale: 3 }).notNull().default("0"),
    minimumStock: numeric("minimum_stock", { precision: 14, scale: 3 }).notNull().default("0"),
    unit: varchar("unit", { length: 12 }).notNull().default("UN"),
    imageUrl: text("image_url"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("products_sku_uq").on(t.sku),
    index("products_category_idx").on(t.categoryId),
    index("products_name_idx").on(t.name),
    check("products_price_chk", sql`${t.salePrice} >= 0 AND ${t.costPrice} >= 0`),
  ],
);

/* ---------- Caixa ---------- */
export const cashRegisters = pgTable(
  "cash_registers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    status: cashStatusEnum("status").notNull().default("OPEN"),
    openedBy: uuid("opened_by").notNull().references(() => users.id),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    openingAmount: numeric("opening_amount", { precision: 12, scale: 2 }).notNull().default("0"),
    closedBy: uuid("closed_by").references(() => users.id),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    countedAmount: numeric("counted_amount", { precision: 12, scale: 2 }),
    expectedAmount: numeric("expected_amount", { precision: 12, scale: 2 }),
    difference: numeric("difference", { precision: 12, scale: 2 }),
    closingSummary: jsonb("closing_summary"),
    notes: text("notes"),
  },
  (t) => [
    index("cash_status_idx").on(t.status),
    // Só pode existir um caixa aberto por vez
    uniqueIndex("cash_single_open_uq").on(t.status).where(sql`${t.status} = 'OPEN'`),
  ],
);

/* ---------- Vendas ---------- */
export const sales = pgTable(
  "sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saleNumber: integer("sale_number").notNull().generatedAlwaysAsIdentity({ startWith: 1 }),
    // Chave gerada no navegador a cada carrinho: impede venda duplicada por clique repetido
    idempotencyKey: varchar("idempotency_key", { length: 80 }).notNull(),
    cashRegisterId: uuid("cash_register_id").references(() => cashRegisters.id),
    // Comanda que originou esta venda (null = venda direta do PDV)
    tabId: uuid("tab_id").references(() => tabs.id),
    paymentMethod: paymentMethodEnum("payment_method"),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull().default("0"),
    discount: numeric("discount", { precision: 12, scale: 2 }).notNull().default("0"),
    // Taxa de serviço (comanda): já somada ao total
    serviceFee: numeric("service_fee", { precision: 12, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 12, scale: 2 }).notNull().default("0"),
    amountReceived: numeric("amount_received", { precision: 12, scale: 2 }),
    changeAmount: numeric("change_amount", { precision: 12, scale: 2 }),
    status: saleStatusEnum("status").notNull().default("COMPLETED"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    canceledBy: uuid("canceled_by").references(() => users.id),
    cancelReason: text("cancel_reason"),
  },
  (t) => [
    uniqueIndex("sales_number_uq").on(t.saleNumber),
    uniqueIndex("sales_idempotency_uq").on(t.idempotencyKey),
    index("sales_created_idx").on(t.createdAt),
    index("sales_cash_idx").on(t.cashRegisterId),
    index("sales_status_idx").on(t.status),
    check("sales_total_chk", sql`${t.total} >= 0 AND ${t.discount} >= 0`),
  ],
);

export const saleItems = pgTable(
  "sale_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saleId: uuid("sale_id").notNull().references(() => sales.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    // Preço de referência no momento da venda
    originalUnitPrice: numeric("original_unit_price", { precision: 12, scale: 2 }).notNull(),
    // Preço efetivamente cobrado (0,00 quando bonificação)
    appliedUnitPrice: numeric("applied_unit_price", { precision: 12, scale: 2 }).notNull(),
    total: numeric("total", { precision: 12, scale: 2 }).notNull(),
    isBonus: boolean("is_bonus").notNull().default(false),
    // Degustação: saída de estoque sem cobrança e fora do faturamento (diferente de bonificação)
    isTasting: boolean("is_tasting").notNull().default(false),
  },
  (t) => [
    index("sale_items_sale_idx").on(t.saleId),
    index("sale_items_product_idx").on(t.productId),
    index("sale_items_bonus_idx").on(t.isBonus),
    check("sale_items_qty_chk", sql`${t.quantity} > 0`),
    check("sale_items_bonus_chk", sql`NOT ${t.isBonus} OR ${t.appliedUnitPrice} = 0`),
    check("sale_items_tasting_chk", sql`NOT ${t.isTasting} OR (${t.appliedUnitPrice} = 0 AND NOT ${t.isBonus})`),
  ],
);


/* ---------- Comandas / mesas ---------- */
export const tabs = pgTable(
  "tabs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Nome livre: "Mesa 5", "Balcão 2", "João"...
    label: varchar("label", { length: 40 }).notNull(),
    status: tabStatusEnum("status").notNull().default("OPEN"),
    openedBy: uuid("opened_by").notNull().references(() => users.id),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: uuid("closed_by").references(() => users.id),
    cancelReason: text("cancel_reason"),
  },
  (t) => [
    // Duas comandas ABERTAS não podem ter o mesmo nome (ignora maiúsculas/minúsculas)
    uniqueIndex("tabs_open_label_uq").on(sql`lower(${t.label})`).where(sql`${t.status} = 'OPEN'`),
    index("tabs_status_idx").on(t.status),
  ],
);

export const tabItems = pgTable(
  "tab_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tabId: uuid("tab_id").notNull().references(() => tabs.id),
    productId: uuid("product_id").notNull().references(() => products.id),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    // Preço no momento do lançamento (o cliente paga o que viu no cardápio)
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    addedBy: uuid("added_by").notNull().references(() => users.id),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    // Preenchido ao "Enviar pedido" para a cozinha; itens sem data ainda não foram enviados
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentBatch: uuid("sent_batch"),
  },
  (t) => [
    index("tab_items_tab_idx").on(t.tabId),
    check("tab_items_qty_chk", sql`${t.quantity} > 0`),
  ],
);

/* ---------- Estoque ---------- */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id").notNull().references(() => products.id),
    movementType: movementTypeEnum("movement_type").notNull(),
    // Positivo = entrada, negativo = saída
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    previousBalance: numeric("previous_balance", { precision: 14, scale: 3 }).notNull(),
    newBalance: numeric("new_balance", { precision: 14, scale: 3 }).notNull(),
    referenceId: uuid("reference_id"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stock_mov_product_idx").on(t.productId),
    index("stock_mov_created_idx").on(t.createdAt),
    index("stock_mov_ref_idx").on(t.referenceId),
  ],
);

/* ---------- Notas fiscais ---------- */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accessKey: varchar("access_key", { length: 44 }).notNull(),
    invoiceNumber: varchar("invoice_number", { length: 20 }),
    series: varchar("series", { length: 10 }),
    supplierName: varchar("supplier_name", { length: 200 }),
    supplierDocument: varchar("supplier_document", { length: 20 }),
    issueDate: timestamp("issue_date", { withTimezone: true }),
    totalValue: numeric("total_value", { precision: 14, scale: 2 }),
    xmlContent: text("xml_content"),
    importedBy: uuid("imported_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("invoices_access_key_uq").on(t.accessKey)],
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id),
    supplierProductCode: varchar("supplier_product_code", { length: 60 }),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 14, scale: 3 }).notNull(),
    unit: varchar("unit", { length: 12 }),
    unitPrice: numeric("unit_price", { precision: 14, scale: 4 }).notNull(),
    totalPrice: numeric("total_price", { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [index("invoice_items_invoice_idx").on(t.invoiceId)],
);

/* ---------- Configurações e auditoria ---------- */
export const settings = pgTable("settings", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id),
    action: varchar("action", { length: 60 }).notNull(),
    entity: varchar("entity", { length: 60 }),
    entityId: varchar("entity_id", { length: 80 }),
    details: jsonb("details"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt), index("audit_user_idx").on(t.userId)],
);
