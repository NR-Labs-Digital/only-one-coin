CREATE TABLE "assessment_schemes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"exams" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_schemes_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "assessment_scheme_id" uuid;--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "intensive" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "grade_corrections" ADD COLUMN "exam_scores" jsonb;--> statement-breakpoint
ALTER TABLE "grades" ADD COLUMN "assessment_scheme_id" uuid;--> statement-breakpoint
ALTER TABLE "grades" ADD COLUMN "assessment_intensive" boolean;--> statement-breakpoint
ALTER TABLE "grades" ADD COLUMN "exam_scores" jsonb;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_assessment_scheme_id_assessment_schemes_id_fk" FOREIGN KEY ("assessment_scheme_id") REFERENCES "public"."assessment_schemes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_assessment_scheme_id_assessment_schemes_id_fk" FOREIGN KEY ("assessment_scheme_id") REFERENCES "public"."assessment_schemes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_exams_check" CHECK (("grades"."assessment_scheme_id" is null and "grades"."assessment_intensive" is null and "grades"."exam_scores" is null) or ("grades"."assessment_scheme_id" is not null and "grades"."assessment_intensive" is not null and jsonb_typeof("grades"."exam_scores") = 'object' and ("grades"."score" is null or "grades"."score" = trunc("grades"."score"))));--> statement-breakpoint
-- A scheme (OOC-181) is what every grade computed with it points to: never
-- rewritten. Both layers, never one (packages/db/CLAUDE.md).
REVOKE UPDATE, DELETE ON assessment_schemes FROM ooc_app;
--> statement-breakpoint
DROP TRIGGER IF EXISTS assessment_schemes_append_only ON assessment_schemes;
--> statement-breakpoint
CREATE TRIGGER assessment_schemes_append_only
	BEFORE UPDATE OR DELETE OR TRUNCATE ON assessment_schemes
	FOR EACH STATEMENT EXECUTE FUNCTION forbid_history_rewrite();
--> statement-breakpoint
-- The two schemes of the ticket (OOC-181). `maxInput` is the highest score the
-- teacher types; `bands` turn a Forms score into points, null = the score is
-- the points. The Kids quiz's "14 or more" is a band of its own, not the
-- platform's passing grade (proposal, to confirm with the client).
INSERT INTO assessment_schemes ("key", "name", "exams") VALUES
('adults', 'Adultos', '[
  {"key":"speaking_1","label":"Speaking 1","section":"regular","maxInput":3,"bands":null},
  {"key":"reading_1","label":"Reading 1","section":"regular","maxInput":7,"bands":[{"from":0,"to":1,"points":0},{"from":2,"to":3,"points":1},{"from":4,"to":5,"points":2},{"from":6,"to":7,"points":3}]},
  {"key":"reading_2","label":"Reading 2","section":"regular","maxInput":7,"bands":[{"from":0,"to":1,"points":0},{"from":2,"to":3,"points":1},{"from":4,"to":5,"points":2},{"from":6,"to":7,"points":3}]},
  {"key":"writing","label":"Writing","section":"regular","maxInput":3,"bands":null},
  {"key":"fwe","label":"FWE","section":"final","maxInput":80,"bands":[{"from":0,"to":9,"points":0},{"from":10,"to":20,"points":1},{"from":21,"to":40,"points":2},{"from":41,"to":60,"points":3},{"from":61,"to":80,"points":4}]},
  {"key":"foe","label":"FOE","section":"final","maxInput":4,"bands":null}
]'::jsonb),
('kids', 'Kids', '[
  {"key":"quiz_1","label":"Quiz 1","section":"regular","maxInput":20,"bands":[{"from":0,"to":13,"points":0},{"from":14,"to":20,"points":1}]},
  {"key":"quiz_2","label":"Quiz 2","section":"regular","maxInput":20,"bands":[{"from":0,"to":13,"points":0},{"from":14,"to":20,"points":1}]},
  {"key":"video_1","label":"Video 1","section":"regular","maxInput":2,"bands":null},
  {"key":"video_2","label":"Video 2","section":"regular","maxInput":2,"bands":null},
  {"key":"fwe","label":"FWE","section":"final","maxInput":100,"bands":[{"from":0,"to":20,"points":0},{"from":21,"to":30,"points":1},{"from":31,"to":40,"points":2},{"from":41,"to":50,"points":3},{"from":51,"to":60,"points":4},{"from":61,"to":70,"points":5},{"from":71,"to":80,"points":6},{"from":81,"to":90,"points":7},{"from":91,"to":100,"points":8}]},
  {"key":"foe","label":"FOE","section":"final","maxInput":6,"bands":null}
]'::jsonb);
--> statement-breakpoint
-- The view gains the exams (OOC-181), at the end: CREATE OR REPLACE keeps the
-- columns 0074 defined, in order. The scores are the last change's; the
-- scheme and the intensive flag are the grade's, frozen when it was posted.
CREATE OR REPLACE VIEW "current_grades" AS
SELECT
	g.id AS grade_id,
	g.enrollment_id,
	g.class_group_id,
	CASE WHEN c.id IS NULL THEN g.score ELSE c.score END AS score,
	CASE WHEN c.id IS NULL THEN g.did_not_sit ELSE c.did_not_sit END AS did_not_sit,
	g.created_at AS recorded_at,
	g.recorded_by,
	c.id AS correction_id,
	c.created_at AS corrected_at,
	c.corrected_by,
	coalesce(g.class_group_module_id, g.class_group_id) AS class_group_module_id,
	g.attempt,
	g.register_id,
	r.status AS register_status,
	(r.id IS NULL OR r.status = 'official') AS official,
	CASE WHEN c.id IS NULL THEN g.exam_scores ELSE c.exam_scores END AS exam_scores,
	g.assessment_scheme_id,
	g.assessment_intensive
FROM grades g
LEFT JOIN grade_registers r ON r.id = g.register_id
LEFT JOIN LATERAL (
	SELECT gc.id, gc.score, gc.did_not_sit, gc.created_at, gc.corrected_by, gc.exam_scores
	FROM grade_corrections gc
	WHERE gc.grade_id = g.id
		AND NOT EXISTS (SELECT 1 FROM grade_corrections n WHERE n.replaces_id = gc.id)
) c ON true;
