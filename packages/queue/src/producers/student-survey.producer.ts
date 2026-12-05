import { Queue, type ConnectionOptions } from "bullmq";
import { QUEUE_PREFIX } from "../prefix.js";
import { STUDENT_SURVEY_EVERY_MS, STUDENT_SURVEY_QUEUE } from "../jobs/student-survey.job.js";

export function createStudentSurveyQueue(connection: ConnectionOptions): Queue {
  return new Queue(STUDENT_SURVEY_QUEUE, { connection, prefix: QUEUE_PREFIX });
}

/** Idempotent: upserting the scheduler on every boot leaves exactly one. */
export async function scheduleStudentSurvey(queue: Queue): Promise<void> {
  await queue.upsertJobScheduler(
    STUDENT_SURVEY_QUEUE,
    { every: STUDENT_SURVEY_EVERY_MS },
    { name: STUDENT_SURVEY_QUEUE, opts: { removeOnComplete: true, removeOnFail: 100 } },
  );
}
