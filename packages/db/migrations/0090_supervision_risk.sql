CREATE TABLE "supervision_risk_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"month" char(7) NOT NULL,
	"teacher_id" uuid NOT NULL,
	"level" text,
	"reason" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervision_risk_adjustments_month_check" CHECK ("supervision_risk_adjustments"."month" ~ '^\d{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "supervision_risk_adjustments_level_check" CHECK ("supervision_risk_adjustments"."level" is null or "supervision_risk_adjustments"."level" in ('standout', 'none', 'low', 'medium', 'high')),
	CONSTRAINT "supervision_risk_adjustments_reason_check" CHECK (length("supervision_risk_adjustments"."reason") between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "supervision_risk_months" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"month" char(7) NOT NULL,
	"rules" jsonb NOT NULL,
	"closed_by_user_id" text NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervision_risk_months_month_check" CHECK ("supervision_risk_months"."month" ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "supervision_risk_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"month_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"teacher_name" text NOT NULL,
	"supervision_count" integer NOT NULL,
	"score_sum" integer NOT NULL,
	"score_count" integer NOT NULL,
	"supervision_points" integer NOT NULL,
	"incident_points" integer NOT NULL,
	"total_points" integer NOT NULL,
	"grave" boolean NOT NULL,
	"trend" text NOT NULL,
	"calc_note" text,
	"auto_level" text NOT NULL,
	"adjusted_level" text,
	"adjustment_reason" text,
	"final_level" text NOT NULL,
	"top_failures" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervision_risk_results_trend_check" CHECK ("supervision_risk_results"."trend" in ('insufficient', 'improved', 'stable', 'worsened')),
	CONSTRAINT "supervision_risk_results_calc_note_check" CHECK ("supervision_risk_results"."calc_note" is null or "supervision_risk_results"."calc_note" in ('grave', 'lowered')),
	CONSTRAINT "supervision_risk_results_auto_level_check" CHECK ("supervision_risk_results"."auto_level" in ('standout', 'none', 'low', 'medium', 'high')),
	CONSTRAINT "supervision_risk_results_adjusted_level_check" CHECK ("supervision_risk_results"."adjusted_level" is null or "supervision_risk_results"."adjusted_level" in ('standout', 'none', 'low', 'medium', 'high')),
	CONSTRAINT "supervision_risk_results_final_level_check" CHECK ("supervision_risk_results"."final_level" in ('standout', 'none', 'low', 'medium', 'high'))
);
--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_score_threshold" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_late_moderate_points" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_late_major_points" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_follow_up_points" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_low_points" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_medium_points" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_high_points" integer DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_respect_criterion_key" text DEFAULT 'E3' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_respect_grave_score" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_trend_min_supervisions" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_trend_improved_factor" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_trend_worsened_factor" integer DEFAULT 167 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_lower_if_improved" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_standout_min_supervisions" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "risk_standout_min_average" integer DEFAULT 485 NOT NULL;--> statement-breakpoint
ALTER TABLE "supervision_risk_adjustments" ADD CONSTRAINT "supervision_risk_adjustments_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervision_risk_results" ADD CONSTRAINT "supervision_risk_results_month_id_supervision_risk_months_id_fk" FOREIGN KEY ("month_id") REFERENCES "public"."supervision_risk_months"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervision_risk_results" ADD CONSTRAINT "supervision_risk_results_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supervision_risk_adjustments_month_teacher_idx" ON "supervision_risk_adjustments" USING btree ("month","teacher_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_risk_months_month_uidx" ON "supervision_risk_months" USING btree ("month");--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_risk_results_month_teacher_uidx" ON "supervision_risk_results" USING btree ("month_id","teacher_id");--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_score_threshold_check" CHECK ("platform_settings"."risk_score_threshold" between 1 and 4);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_late_moderate_points_check" CHECK ("platform_settings"."risk_late_moderate_points" between 0 and 100);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_late_major_points_check" CHECK ("platform_settings"."risk_late_major_points" between 0 and 100);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_follow_up_points_check" CHECK ("platform_settings"."risk_follow_up_points" between 0 and 100);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_low_points_check" CHECK ("platform_settings"."risk_low_points" between 1 and 1000);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_medium_points_check" CHECK ("platform_settings"."risk_medium_points" between 1 and 1000);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_high_points_check" CHECK ("platform_settings"."risk_high_points" between 1 and 1000);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_respect_grave_score_check" CHECK ("platform_settings"."risk_respect_grave_score" between 1 and 5);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_trend_min_supervisions_check" CHECK ("platform_settings"."risk_trend_min_supervisions" between 2 and 100);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_trend_improved_factor_check" CHECK ("platform_settings"."risk_trend_improved_factor" between 1 and 100);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_trend_worsened_factor_check" CHECK ("platform_settings"."risk_trend_worsened_factor" between 100 and 1000);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_standout_min_supervisions_check" CHECK ("platform_settings"."risk_standout_min_supervisions" between 1 and 100);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_standout_min_average_check" CHECK ("platform_settings"."risk_standout_min_average" between 100 and 500);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_respect_criterion_key_check" CHECK (length("platform_settings"."risk_respect_criterion_key") between 1 and 20);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_risk_points_order_check" CHECK ("platform_settings"."risk_low_points" < "platform_settings"."risk_medium_points" and "platform_settings"."risk_medium_points" < "platform_settings"."risk_high_points");
--> statement-breakpoint
-- Better Auth's "user" lives outside schema.ts: the FKs are written by hand,
-- as in 0086/0089. Every adjustment and every close is a person's.
ALTER TABLE "supervision_risk_adjustments" ADD CONSTRAINT "supervision_risk_adjustments_created_by_user_id_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE restrict;
--> statement-breakpoint
ALTER TABLE "supervision_risk_months" ADD CONSTRAINT "supervision_risk_months_closed_by_user_id_user_fk" FOREIGN KEY ("closed_by_user_id") REFERENCES "user"("id") ON DELETE restrict;
--> statement-breakpoint
-- The risk pyramid's adjustments, closed months and frozen results
-- (OOC-214) are a record, never rewritten. Both layers, never one
-- (packages/db/CLAUDE.md).
REVOKE UPDATE, DELETE ON supervision_risk_adjustments FROM ooc_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON supervision_risk_months FROM ooc_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE ON supervision_risk_results FROM ooc_app;
--> statement-breakpoint
DROP TRIGGER IF EXISTS supervision_risk_adjustments_append_only ON supervision_risk_adjustments;
--> statement-breakpoint
CREATE TRIGGER supervision_risk_adjustments_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON supervision_risk_adjustments
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
DROP TRIGGER IF EXISTS supervision_risk_months_append_only ON supervision_risk_months;
--> statement-breakpoint
CREATE TRIGGER supervision_risk_months_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON supervision_risk_months
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
DROP TRIGGER IF EXISTS supervision_risk_results_append_only ON supervision_risk_results;
--> statement-breakpoint
CREATE TRIGGER supervision_risk_results_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON supervision_risk_results
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
