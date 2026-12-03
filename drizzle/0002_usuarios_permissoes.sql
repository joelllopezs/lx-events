ALTER TYPE "public"."role" ADD VALUE 'MANAGER' BEFORE 'OPERATOR';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "permissions" jsonb;