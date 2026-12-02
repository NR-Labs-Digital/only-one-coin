CREATE TABLE "supervision_month_analyses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"month" text NOT NULL,
	"main_message" text,
	"conclusions" text,
	"problems" text,
	"actions" text,
	"decisions" text,
	"updated_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervision_month_analyses_month_check" CHECK ("supervision_month_analyses"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "supervision_month_analyses_texts_check" CHECK (("supervision_month_analyses"."main_message" is null or length("supervision_month_analyses"."main_message") between 1 and 5000) and ("supervision_month_analyses"."conclusions" is null or length("supervision_month_analyses"."conclusions") between 1 and 5000) and ("supervision_month_analyses"."problems" is null or length("supervision_month_analyses"."problems") between 1 and 5000) and ("supervision_month_analyses"."actions" is null or length("supervision_month_analyses"."actions") between 1 and 5000) and ("supervision_month_analyses"."decisions" is null or length("supervision_month_analyses"."decisions") between 1 and 5000))
);
--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "supervision_institutional_percent" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_month_analyses_month_uidx" ON "supervision_month_analyses" USING btree ("month");--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_supervision_institutional_percent_check" CHECK ("platform_settings"."supervision_institutional_percent" between 1 and 100);--> statement-breakpoint
-- Better Auth's "user" lives outside schema.ts: the FK is written by hand,
-- as in 0090/0091. Every edit of a month's analysis is a person's. The table
-- is edited in place (OOC-175), so it stays out of the append-only lock.
ALTER TABLE "supervision_month_analyses" ADD CONSTRAINT "supervision_month_analyses_updated_by_user_id_user_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "user"("id") ON DELETE restrict;
