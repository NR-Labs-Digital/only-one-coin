ALTER TABLE "class_groups" ADD COLUMN "almost_full_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "class_group_almost_full_percent" integer DEFAULT 80 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_class_group_almost_full_percent_check" CHECK ("platform_settings"."class_group_almost_full_percent" between 1 and 100);--> statement-breakpoint
-- `almost_full_notified_at is null` sits in the WHERE of the alert (OOC-216).
ANALYZE "class_groups";
