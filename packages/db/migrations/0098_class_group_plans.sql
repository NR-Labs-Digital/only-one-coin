CREATE TABLE "class_group_plans" (
	"class_group_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_group_plans_class_group_id_plan_id_pk" PRIMARY KEY("class_group_id","plan_id")
);
--> statement-breakpoint
ALTER TABLE "class_group_plans" ADD CONSTRAINT "class_group_plans_class_group_id_class_groups_id_fk" FOREIGN KEY ("class_group_id") REFERENCES "public"."class_groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_group_plans" ADD CONSTRAINT "class_group_plans_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "class_group_plans_plan_id_idx" ON "class_group_plans" USING btree ("plan_id");