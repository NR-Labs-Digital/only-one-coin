ALTER TABLE "classroom_accounts" ADD COLUMN "is_demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- `is_demo = false` sits in the WHERE of the accounts list (OOC-221).
ANALYZE "classroom_accounts";
