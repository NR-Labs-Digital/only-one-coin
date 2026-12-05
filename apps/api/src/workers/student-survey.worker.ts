import { Worker, type ConnectionOptions } from "bullmq";
import { DEFAULT_LOCALE, type SendSurveyInvitationsUseCase } from "@ooc/domain";
import { QUEUE_PREFIX, STUDENT_SURVEY_QUEUE } from "@ooc/queue";
import type { FastifyBaseLogger } from "fastify";

/**
 * The invitation to the students' survey of their teacher (OOC-165). Keeps
 * nothing of its own: the dedupe key is the enrollment, the module run and the
 * window, so the hourly ticks of an open window write once. es-PE, as every
 * enrollment e-mail written by the platform itself.
 */
export function startStudentSurveyWorker(
  connection: ConnectionOptions,
  logger: FastifyBaseLogger,
  deps: { send: SendSurveyInvitationsUseCase },
): Worker {
  return new Worker(
    STUDENT_SURVEY_QUEUE,
    async () => {
      const { queued } = await deps.send.run({ locale: DEFAULT_LOCALE, now: new Date() });
      if (queued > 0) logger.info({ queued }, "student survey invitations queued");
    },
    { connection, prefix: QUEUE_PREFIX, concurrency: 1 },
  );
}
