CREATE TABLE "supervision_report_sends" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"report_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"month" text NOT NULL,
	"recipient" text NOT NULL,
	"attempt" integer NOT NULL,
	"outbox_id" uuid NOT NULL,
	"sent_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervision_report_sends_month_check" CHECK ("supervision_report_sends"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "supervision_report_sends_attempt_check" CHECK ("supervision_report_sends"."attempt" >= 1)
);
--> statement-breakpoint
ALTER TABLE "supervision_report_sends" ADD CONSTRAINT "supervision_report_sends_report_id_supervision_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."supervision_reports"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervision_report_sends" ADD CONSTRAINT "supervision_report_sends_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervision_report_sends" ADD CONSTRAINT "supervision_report_sends_outbox_id_outbox_id_fk" FOREIGN KEY ("outbox_id") REFERENCES "public"."outbox"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_report_sends_report_recipient_attempt_uidx" ON "supervision_report_sends" USING btree ("report_id",lower("recipient"),"attempt");--> statement-breakpoint
CREATE INDEX "supervision_report_sends_month_idx" ON "supervision_report_sends" USING btree ("month");--> statement-breakpoint
-- Better Auth's "user" lives outside schema.ts: the FK is written by hand,
-- as in 0091. Every send is a person's.
ALTER TABLE "supervision_report_sends" ADD CONSTRAINT "supervision_report_sends_sent_by_user_id_user_fk" FOREIGN KEY ("sent_by_user_id") REFERENCES "user"("id") ON DELETE restrict;
--> statement-breakpoint
-- A send is a record, never rewritten: a retry is the next attempt (OOC-177).
-- Both layers, never one (packages/db/CLAUDE.md).
REVOKE UPDATE, DELETE ON supervision_report_sends FROM ooc_app;
--> statement-breakpoint
DROP TRIGGER IF EXISTS supervision_report_sends_append_only ON supervision_report_sends;
--> statement-breakpoint
CREATE TRIGGER supervision_report_sends_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON supervision_report_sends
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
