CREATE TABLE "supervision_incident_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"points" integer NOT NULL,
	"grave" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "supervision_incident_types_points_check" CHECK ("supervision_incident_types"."points" between 0 and 100),
	CONSTRAINT "supervision_incident_types_position_check" CHECK ("supervision_incident_types"."position" between 0 and 1000),
	CONSTRAINT "supervision_incident_types_name_check" CHECK (length("supervision_incident_types"."name") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "supervision_incidents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"recorded_by_user_id" text NOT NULL,
	"teacher_id" uuid NOT NULL,
	"incident_date" date NOT NULL,
	"type_id" uuid NOT NULL,
	"points" integer NOT NULL,
	"grave" boolean NOT NULL,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "supervision_incidents_points_check" CHECK ("supervision_incidents"."points" >= 0),
	CONSTRAINT "supervision_incidents_description_check" CHECK (length("supervision_incidents"."description") between 1 and 5000)
);
--> statement-breakpoint
ALTER TABLE "supervision_incidents" ADD CONSTRAINT "supervision_incidents_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supervision_incidents" ADD CONSTRAINT "supervision_incidents_type_id_supervision_incident_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."supervision_incident_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supervision_incident_types_name_live_uidx" ON "supervision_incident_types" USING btree ("name_key") WHERE "supervision_incident_types"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "supervision_incidents_teacher_day_idx" ON "supervision_incidents" USING btree ("teacher_id","incident_date");--> statement-breakpoint
CREATE INDEX "supervision_incidents_recorder_day_idx" ON "supervision_incidents" USING btree ("recorded_by_user_id","incident_date");--> statement-breakpoint
CREATE INDEX "supervision_incidents_day_idx" ON "supervision_incidents" USING btree ("incident_date");--> statement-breakpoint
-- Better Auth's "user" lives outside schema.ts: the FK is written by hand,
-- as in 0086/0087. Every incident is a person's.
ALTER TABLE "supervision_incidents" ADD CONSTRAINT "supervision_incidents_recorded_by_user_id_user_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "user"("id") ON DELETE restrict;
--> statement-breakpoint
-- The eight types of the client's INCIDENCIAS sheet (OOC-173). GRAVE is a
-- mark, not a number: those three carry 0 points (the OOC-214 rule). The
-- name key is the name without case, accents or extra spaces (languageKey).
INSERT INTO "supervision_incident_types" ("name", "name_key", "points", "grave", "position") VALUES
  ('No responde comunicados, mensajes o llamadas', 'no responde comunicados, mensajes o llamadas', 3, false, 1),
  ('La supervisión tuvo que hacer su tarea (subir grabación, anuncio o notas)', 'la supervision tuvo que hacer su tarea (subir grabacion, anuncio o notas)', 3, false, 2),
  ('Retraso reiterado en notas o Classroom', 'retraso reiterado en notas o classroom', 3, false, 3),
  ('Irresponsabilidad (no avisa ausencias, no cumple acuerdos)', 'irresponsabilidad (no avisa ausencias, no cumple acuerdos)', 5, false, 4),
  ('Falta de respeto a asesoría o supervisión', 'falta de respeto a asesoria o supervision', 0, true, 5),
  ('Problema con alumnos en clase', 'problema con alumnos en clase', 0, true, 6),
  ('Falta ética grave (captar alumnos de la institución)', 'falta etica grave (captar alumnos de la institucion)', 0, true, 7),
  ('Otro', 'otro', 2, false, 8);
