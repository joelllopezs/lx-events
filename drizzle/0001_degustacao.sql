ALTER TYPE "public"."movement_type" ADD VALUE 'TASTING_OUT' BEFORE 'ADJUSTMENT';--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "is_tasting" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_tasting_chk" CHECK (NOT "sale_items"."is_tasting" OR ("sale_items"."applied_unit_price" = 0 AND NOT "sale_items"."is_bonus"));