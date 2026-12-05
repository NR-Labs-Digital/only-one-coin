CREATE TABLE "student_survey_forms" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"version" text NOT NULL,
	"groups" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_survey_forms_version_unique" UNIQUE("version")
);
--> statement-breakpoint
CREATE TABLE "student_survey_responses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"form_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"class_group_module_id" uuid NOT NULL,
	"teacher_id" uuid NOT NULL,
	"module" integer,
	"full_course" boolean DEFAULT false NOT NULL,
	"module_ends_on" date NOT NULL,
	"respondent" text NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_survey_responses_respondent_check" CHECK ("student_survey_responses"."respondent" in ('student', 'guardian')),
	CONSTRAINT "student_survey_responses_comment_check" CHECK ("student_survey_responses"."comment" is null or length("student_survey_responses"."comment") between 1 and 2000),
	CONSTRAINT "student_survey_responses_module_check" CHECK ("student_survey_responses"."module" is null or "student_survey_responses"."module" > 0)
);
--> statement-breakpoint
CREATE TABLE "student_survey_scores" (
	"response_id" uuid NOT NULL,
	"item_key" text NOT NULL,
	"score" smallint NOT NULL,
	CONSTRAINT "student_survey_scores_response_id_item_key_pk" PRIMARY KEY("response_id","item_key"),
	CONSTRAINT "student_survey_scores_score_check" CHECK ("student_survey_scores"."score" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "student_survey_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "student_survey_days_before_end" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD COLUMN "student_survey_open_hours" integer DEFAULT 48 NOT NULL;--> statement-breakpoint
ALTER TABLE "student_survey_responses" ADD CONSTRAINT "student_survey_responses_form_id_student_survey_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."student_survey_forms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_survey_responses" ADD CONSTRAINT "student_survey_responses_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_survey_responses" ADD CONSTRAINT "student_survey_responses_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_survey_responses" ADD CONSTRAINT "student_survey_responses_class_group_module_fk" FOREIGN KEY ("class_group_module_id") REFERENCES "public"."class_group_modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_survey_scores" ADD CONSTRAINT "student_survey_scores_response_fk" FOREIGN KEY ("response_id") REFERENCES "public"."student_survey_responses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "student_survey_responses_window_uidx" ON "student_survey_responses" USING btree ("enrollment_id","class_group_module_id","module_ends_on");--> statement-breakpoint
CREATE INDEX "student_survey_responses_ends_on_idx" ON "student_survey_responses" USING btree ("module_ends_on");--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_student_survey_days_before_end_check" CHECK ("platform_settings"."student_survey_days_before_end" between 0 and 30);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_student_survey_open_hours_check" CHECK ("platform_settings"."student_survey_open_hours" between 1 and 336);--> statement-breakpoint
-- The survey's versions, answers and ratings (OOC-165) are what the metrics
-- read: published or given once, never rewritten. Both layers, never one
-- (packages/db/CLAUDE.md).
REVOKE UPDATE, DELETE ON student_survey_forms, student_survey_responses, student_survey_scores FROM ooc_app;
--> statement-breakpoint
DROP TRIGGER IF EXISTS student_survey_forms_append_only ON student_survey_forms;
--> statement-breakpoint
CREATE TRIGGER student_survey_forms_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON student_survey_forms
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
DROP TRIGGER IF EXISTS student_survey_responses_append_only ON student_survey_responses;
--> statement-breakpoint
CREATE TRIGGER student_survey_responses_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON student_survey_responses
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
DROP TRIGGER IF EXISTS student_survey_scores_append_only ON student_survey_scores;
--> statement-breakpoint
CREATE TRIGGER student_survey_scores_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON student_survey_scores
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
-- The client's current survey (Google Forms, answer of 01/12/2026): only the
-- rating questions — who, which teacher, module and schedule come from the
-- enrollment. Five groups (the supervision form's), eleven statements rated
-- 5 (Totalmente de acuerdo) to 1 (Totalmente en desacuerdo), in the three
-- portal languages.
INSERT INTO student_survey_forms ("version", "groups") VALUES ('2027', '[
  {"key":"A","label":{"es-PE":"Dominio del contenido","pt-BR":"Domínio do conteúdo","en":"Subject knowledge"},"items":[
    {"key":"A1","label":{"es-PE":"Domina el tema y explica con seguridad","pt-BR":"Domina o tema e explica com segurança","en":"Knows the subject and explains it with confidence"}},
    {"key":"A2","label":{"es-PE":"Da ejemplos y explicaciones claras","pt-BR":"Dá exemplos e explicações claras","en":"Gives clear examples and explanations"}}]},
  {"key":"B","label":{"es-PE":"Desarrollo de la clase","pt-BR":"Desenvolvimento da aula","en":"How the class runs"},"items":[
    {"key":"B1","label":{"es-PE":"Hace las clases dinámicas","pt-BR":"Faz as aulas dinâmicas","en":"Makes the classes engaging"}},
    {"key":"B2","label":{"es-PE":"Fomenta la participación de todos","pt-BR":"Incentiva a participação de todos","en":"Encourages everyone to take part"}},
    {"key":"B3","label":{"es-PE":"Responde claramente las dudas","pt-BR":"Responde às dúvidas com clareza","en":"Answers questions clearly"}}]},
  {"key":"C","label":{"es-PE":"Evaluaciones","pt-BR":"Avaliações","en":"Assessment"},"items":[
    {"key":"C1","label":{"es-PE":"Explica claramente cómo serás evaluado","pt-BR":"Explica com clareza como você será avaliado","en":"Explains clearly how you will be assessed"}},
    {"key":"C2","label":{"es-PE":"Entrega las calificaciones a tiempo","pt-BR":"Entrega as notas no prazo","en":"Returns grades on time"}}]},
  {"key":"D","label":{"es-PE":"Gestión digital","pt-BR":"Gestão digital","en":"Online classroom"},"items":[
    {"key":"D1","label":{"es-PE":"Sube las grabaciones y materiales a tiempo","pt-BR":"Publica as gravações e os materiais no prazo","en":"Uploads recordings and materials on time"}},
    {"key":"D2","label":{"es-PE":"Mantiene el Classroom ordenado","pt-BR":"Mantém o Classroom organizado","en":"Keeps the Classroom tidy"}}]},
  {"key":"E","label":{"es-PE":"Comportamiento profesional","pt-BR":"Comportamento profissional","en":"Professional conduct"},"items":[
    {"key":"E1","label":{"es-PE":"Llega puntual y cumple el horario completo","pt-BR":"Chega pontualmente e cumpre o horário completo","en":"Starts on time and teaches the full class"}},
    {"key":"E2","label":{"es-PE":"Trata con respeto a los alumnos","pt-BR":"Trata os alunos com respeito","en":"Treats students with respect"}}]}
]'::jsonb);
