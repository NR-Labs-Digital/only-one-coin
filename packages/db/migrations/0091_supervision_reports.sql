CREATE TABLE "supervision_report_topics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"keywords" text[] NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "supervision_report_topics_name_check" CHECK (length("supervision_report_topics"."name") between 1 and 200),
	CONSTRAINT "supervision_report_topics_keywords_check" CHECK (cardinality("supervision_report_topics"."keywords") between 1 and 50),
	CONSTRAINT "supervision_report_topics_position_check" CHECK ("supervision_report_topics"."position" between 0 and 1000)
);
--> statement-breakpoint
CREATE TABLE "supervision_reports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"teacher_id" uuid NOT NULL,
	"month" text NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"input_key" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supervision_reports_month_check" CHECK ("supervision_reports"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "supervision_reports_version_check" CHECK ("supervision_reports"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "supervision_reports" ADD CONSTRAINT "supervision_reports_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_report_topics_name_live_uidx" ON "supervision_report_topics" USING btree ("name_key") WHERE "supervision_report_topics"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_reports_teacher_month_version_uidx" ON "supervision_reports" USING btree ("teacher_id","month","version");--> statement-breakpoint
CREATE INDEX "supervision_reports_month_idx" ON "supervision_reports" USING btree ("month");--> statement-breakpoint
-- Better Auth's "user" lives outside schema.ts: the FK is written by hand,
-- as in 0089. Every report version is a person's.
ALTER TABLE "supervision_reports" ADD CONSTRAINT "supervision_reports_created_by_user_id_user_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE restrict;
--> statement-breakpoint
-- A generated report is a record, never rewritten: remaking it inserts the
-- next version (OOC-174). Both layers, never one (packages/db/CLAUDE.md).
REVOKE UPDATE, DELETE ON supervision_reports FROM ooc_app;
--> statement-breakpoint
DROP TRIGGER IF EXISTS supervision_reports_append_only ON supervision_reports;
--> statement-breakpoint
CREATE TRIGGER supervision_reports_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON supervision_reports
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
-- The 20 themes of the client's script (RP_TEMAS), in its order, each regex
-- turned into plain keywords: `x*` matches a word start, `x` the whole word.
-- The name key is the name without case, accents or extra spaces (languageKey).
INSERT INTO "supervision_report_topics" ("name", "name_key", "keywords", "position") VALUES
  ('Puntualidad', 'puntualidad', ARRAY['puntual*', 'punctual*', 'ingres*', 'on time', 'llegada*', 'tarde', 'late'], 1),
  ('Grabación de la clase', 'grabacion de la clase', ARRAY['grab*', 'record*'], 2),
  ('Explicaciones claras', 'explicaciones claras', ARRAY['explica*', 'explanation*', 'clarity', 'claridad', 'clear*'], 3),
  ('Participación de los estudiantes', 'participacion de los estudiantes', ARRAY['participa*', 'engag*', 'interac*'], 4),
  ('Tono de voz', 'tono de voz', ARRAY['voz', 'voice*', 'tono*', 'tone*', 'entona*', 'intonation*'], 5),
  ('Dinamismo y energía', 'dinamismo y energia', ARRAY['dinam*', 'dynam*', 'energ*', 'entusias*', 'enthusias*', 'motiva*'], 6),
  ('Manejo del tiempo', 'manejo del tiempo', ARRAY['tiempo*', 'time manag*', 'timing', 'pacing', 'ritmo*', 'avance*', 'pace'], 7),
  ('Uso de recursos y materiales', 'uso de recursos y materiales', ARRAY['recurso*', 'resource*', 'material*', 'diapositiv*', 'slide*', 'pizarra*', 'whiteboard*', 'anotacion*', 'annotation*', 'pantalla*', 'screen*', 'visual*', 'video*', 'juego*', 'game*', 'kahoot*', 'wordwall*'], 8),
  ('Ambiente de la clase', 'ambiente de la clase', ARRAY['ambiente*', 'environment*', 'respet*', 'trato*', 'amabl*', 'rapport*', 'confianza*'], 9),
  ('Retroalimentación y corrección', 'retroalimentacion y correccion', ARRAY['feedback*', 'retroalim*', 'correc*'], 10),
  ('Atención a dudas', 'atencion a dudas', ARRAY['duda*', 'consult*', 'question*', 'doubt*'], 11),
  ('Uso del inglés y pronunciación', 'uso del ingles y pronunciacion', ARRAY['ingles*', 'english*', 'target language*', 'idioma*', 'pronunci*', 'speaking*', 'vocab*'], 12),
  ('Gestión del Classroom', 'gestion del classroom', ARRAY['classroom*', 'anuncio*', 'announce*', 'publica*', 'subir*', 'upload*', 'tarea*', 'homework*'], 13),
  ('Cámara encendida', 'camara encendida', ARRAY['camara*', 'camera*'], 14),
  ('Conexión y audio', 'conexion y audio', ARRAY['conexi*', 'connection*', 'internet*', 'audio*', 'microf*'], 15),
  ('Instrucciones', 'instrucciones', ARRAY['instruc*'], 16),
  ('Organización de la clase', 'organizacion de la clase', ARRAY['organiz*', 'estructur*', 'structure*', 'planific*', 'warm*', 'secuencia*', 'orden de la clase'], 17),
  ('Uso de ejemplos', 'uso de ejemplos', ARRAY['ejemplo*', 'example*'], 18),
  ('Comunicación por correo', 'comunicacion por correo', ARRAY['correo*', 'email*', 'e-mail*', 'mail'], 19),
  ('Evaluaciones y notas', 'evaluaciones y notas', ARRAY['evaluaci*', 'assessment*', 'examen*', 'exam', 'quiz*', 'nota', 'notas'], 20);
