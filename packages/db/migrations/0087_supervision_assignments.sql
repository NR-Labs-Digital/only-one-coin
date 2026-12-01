CREATE TABLE "supervision_assignments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supervisor_user_id" text NOT NULL,
	"class_group_module_id" uuid NOT NULL,
	"assigned_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "supervision_assignments" ADD CONSTRAINT "supervision_assignments_class_group_module_id_class_group_modules_id_fk" FOREIGN KEY ("class_group_module_id") REFERENCES "public"."class_group_modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_assignments_live_uidx" ON "supervision_assignments" USING btree ("supervisor_user_id","class_group_module_id") WHERE "supervision_assignments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "supervision_assignments_run_idx" ON "supervision_assignments" USING btree ("class_group_module_id") WHERE "supervision_assignments"."deleted_at" is null;--> statement-breakpoint
-- Better Auth's "user" lives outside schema.ts: the FKs are written by hand,
-- as in 0086. Every assignment is a person's, made by a person.
ALTER TABLE "supervision_assignments" ADD CONSTRAINT "supervision_assignments_supervisor_user_id_user_fk" FOREIGN KEY ("supervisor_user_id") REFERENCES "user"("id") ON DELETE restrict;
--> statement-breakpoint
ALTER TABLE "supervision_assignments" ADD CONSTRAINT "supervision_assignments_assigned_by_user_id_user_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "user"("id") ON DELETE restrict;
