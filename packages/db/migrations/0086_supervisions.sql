CREATE TABLE "supervision_forms" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"version" text NOT NULL,
	"criteria" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervision_forms_version_unique" UNIQUE("version")
);
--> statement-breakpoint
CREATE TABLE "supervision_scores" (
	"supervision_id" uuid NOT NULL,
	"criterion_key" text NOT NULL,
	"score" smallint NOT NULL,
	CONSTRAINT "supervision_scores_supervision_id_criterion_key_pk" PRIMARY KEY("supervision_id","criterion_key"),
	CONSTRAINT "supervision_scores_score_check" CHECK ("supervision_scores"."score" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "supervisions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"form_id" uuid NOT NULL,
	"supervisor_user_id" text NOT NULL,
	"class_group_module_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"module" integer,
	"full_course" boolean DEFAULT false NOT NULL,
	"slots" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"session_date" date NOT NULL,
	"session_number" integer NOT NULL,
	"students_connected" integer NOT NULL,
	"classroom_count" integer NOT NULL,
	"device_issues" text[] NOT NULL,
	"arrival" text NOT NULL,
	"requires_follow_up" boolean NOT NULL,
	"positive_notes" text,
	"improvement_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "supervisions_session_number_check" CHECK ("supervisions"."session_number" >= 1),
	CONSTRAINT "supervisions_students_connected_check" CHECK ("supervisions"."students_connected" >= 0),
	CONSTRAINT "supervisions_classroom_count_check" CHECK ("supervisions"."classroom_count" >= 1),
	CONSTRAINT "supervisions_module_check" CHECK ("supervisions"."module" is null or "supervisions"."module" > 0),
	CONSTRAINT "supervisions_arrival_check" CHECK ("supervisions"."arrival" in ('early', 'on_time', 'late_minor', 'late_moderate', 'late_major')),
	CONSTRAINT "supervisions_device_issues_check" CHECK (cardinality("supervisions"."device_issues") >= 1 and "supervisions"."device_issues" <@ array['audio', 'camera', 'connection', 'device', 'none']::text[] and (not 'none' = any("supervisions"."device_issues") or cardinality("supervisions"."device_issues") = 1)),
	CONSTRAINT "supervisions_notes_check" CHECK (("supervisions"."positive_notes" is null or length("supervisions"."positive_notes") between 1 and 5000) and ("supervisions"."improvement_notes" is null or length("supervisions"."improvement_notes") between 1 and 5000))
);
--> statement-breakpoint
ALTER TABLE "supervision_scores" ADD CONSTRAINT "supervision_scores_supervision_id_supervisions_id_fk" FOREIGN KEY ("supervision_id") REFERENCES "public"."supervisions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisions" ADD CONSTRAINT "supervisions_form_id_supervision_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."supervision_forms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisions" ADD CONSTRAINT "supervisions_class_group_module_id_class_group_modules_id_fk" FOREIGN KEY ("class_group_module_id") REFERENCES "public"."class_group_modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervisions" ADD CONSTRAINT "supervisions_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supervisions_supervisor_run_day_uidx" ON "supervisions" USING btree ("supervisor_user_id","class_group_module_id","session_date") WHERE "supervisions"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "supervisions_supervisor_day_idx" ON "supervisions" USING btree ("supervisor_user_id","session_date");--> statement-breakpoint
CREATE INDEX "supervisions_teacher_day_idx" ON "supervisions" USING btree ("teacher_id","session_date");--> statement-breakpoint
CREATE INDEX "supervisions_session_date_idx" ON "supervisions" USING btree ("session_date");--> statement-breakpoint
-- Better Auth's "user" lives outside schema.ts: the FK is written by hand, as
-- in 0079. Every supervision is a person's.
ALTER TABLE "supervisions" ADD CONSTRAINT "supervisions_supervisor_user_id_user_fk" FOREIGN KEY ("supervisor_user_id") REFERENCES "user"("id") ON DELETE restrict;
--> statement-breakpoint
-- A version of the supervision form (OOC-168) is what every supervision filled
-- in with it points to: published once, never rewritten. Both layers, never
-- one (packages/db/CLAUDE.md).
REVOKE UPDATE, DELETE ON supervision_forms FROM ooc_app;
--> statement-breakpoint
DROP TRIGGER IF EXISTS supervision_forms_append_only ON supervision_forms;
--> statement-breakpoint
CREATE TRIGGER supervision_forms_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON supervision_forms
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
-- The 2027 form (the client's "2027 TEACHER EVALUATION FORM"): fifteen
-- criteria in five groups, rated 1 to 5. The keys stay the same across
-- versions while a criterion does, so metrics compare years.
INSERT INTO supervision_forms ("version", "criteria") VALUES ('2027', '[
  {"key":"A","label":"Dominio del contenido","criteria":[{"key":"A1","label":"Domina el tema"},{"key":"A2","label":"Contenido adecuado al nivel"},{"key":"A3","label":"Uso de ejemplos y recursos"}]},
  {"key":"B","label":"Desarrollo de la clase","criteria":[{"key":"B1","label":"Voz clara y audible"},{"key":"B2","label":"Dinamismo, lenguaje corporal, interacción"},{"key":"B3","label":"Explicaciones claras"}]},
  {"key":"C","label":"Evaluaciones","criteria":[{"key":"C1","label":"Evaluaciones alineadas a lineamientos"}]},
  {"key":"D","label":"Gestión digital","criteria":[{"key":"D1","label":"Organización del Classroom"},{"key":"D2","label":"Publicación oportuna de anuncios y grabaciones"},{"key":"D3","label":"Compartir materiales en el espacio correspondiente"},{"key":"D4","label":"Publicación oportuna de notas"}]},
  {"key":"E","label":"Comportamiento profesional","criteria":[{"key":"E1","label":"Puntualidad (inicio y cierre)"},{"key":"E2","label":"Cámara encendida"},{"key":"E3","label":"Trato respetuoso"},{"key":"E4","label":"Atención a dudas"}]}
]'::jsonb);
