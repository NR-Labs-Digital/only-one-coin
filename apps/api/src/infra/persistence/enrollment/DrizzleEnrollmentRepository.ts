import {
  Enrollment,
  PlanNotSoldByClassGroupError,
  ReceiptNotReadyError,
  Payment,
  type EmailNotification,
  type EnrollmentOrigin,
  type IEnrollmentRepository,
  type PaymentMethod,
  type PaymentStatus,
  type SeatPlacement,
  type SeatStatus,
} from "@ooc/domain";
import { enrollments, payments, receiptUploads, waitlistEntries } from "@ooc/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { recordMonthlyEntryModules } from "@/infra/persistence/payment/monthlyEntryModule.js";
import type { Db } from "@/infra/db/client.js";
import type { ClassGroupAlmostFullAlert } from "@/infra/persistence/catalog/almostFullAlert.js";
import { insertOutboxEmails } from "@/infra/persistence/notification/DrizzleOutboxRepository.js";
import { assertOperationNumberUnused } from "./operationNumberGuard.js";
import { takeManualSeatInOrder } from "./takeManualSeat.js";
import { offerOf } from "./classGroupOffer.js";
import { entryModuleIdOf } from "@/infra/persistence/catalog/classGroupModuleSql.js";
import { classGroupSellsPlanSql } from "@/infra/persistence/catalog/classGroupPlanSql.js";

export class DrizzleEnrollmentRepository implements IEnrollmentRepository {
  constructor(
    private readonly db: Db,
    /** Tells the team when a seat taken here leaves the class group almost full (OOC-216). */
    private readonly alert: ClassGroupAlmostFullAlert,
  ) {}

  async createWithPayment(params: {
    enrollment: Enrollment;
    payment: Payment;
    notifications: EmailNotification[];
    receipt: { receiptUploadId: string; uploadedBy: string };
    allowOverCapacity?: boolean;
    placement?: SeatPlacement;
  }): Promise<{ enrollment: Enrollment; payment: Payment }> {
    const { enrollment, payment } = params;

    return this.db.transaction(async (tx) => {
      // The receipt is mandatory (OOC-146): this account's own upload,
      // confirmed, and not yet paying for anything. Locked first, so two
      // submits with the same file never both attach it — and checked before
      // the seat is taken, so a refusal costs nothing to undo.
      const [receipt] = await tx
        .select({ id: receiptUploads.id })
        .from(receiptUploads)
        .where(
          and(
            eq(receiptUploads.id, params.receipt.receiptUploadId),
            eq(receiptUploads.uploadedBy, params.receipt.uploadedBy),
            inArray(receiptUploads.status, ["uploaded", "processed"]),
            isNull(receiptUploads.paymentId),
          ),
        )
        .for("update");
      if (!receipt) {
        throw new ReceiptNotReadyError();
      }

      // Staff typing an operation number that already paid for someone else
      // is refused the same way the checkout is (OOC-22) — before the seat
      // is taken, so a refusal costs nothing to undo.
      await assertOperationNumberUnused(tx, {
        method: payment.method,
        operationNumber: payment.operationNumber ?? "",
      });

      // The schedule (OOC-145): the class groups of the named one's offer
      // that are on sale — the same siblings the picker grouped and the
      // checkout claim fills —, in fill order. Nothing of it on sale any more
      // (the window closed meanwhile): the named one, as staff may act
      // outside the window.
      const named = enrollment.classGroupId;

      // The class group sells the plan (OOC-219) — the same refusal as the
      // checkout's. Its siblings sell the same plans (`classGroupOfferKey`),
      // so wherever the seat lands below, the plan is on sale there.
      const sells = await tx.execute<{ sells: boolean }>(
        sql`select ${classGroupSellsPlanSql(
          named,
          sql`(select pp.plan_id from "plan_prices" pp where pp.id = ${enrollment.planPriceId}::uuid)`,
        )} as sells`,
      );
      if (!sells.rows[0]?.sells) throw new PlanNotSoldByClassGroupError();

      const siblings = params.placement === "schedule" ? await offerOf(tx, named) : [];
      const seat = await takeManualSeatInOrder(tx, {
        alert: this.alert,
        candidates: siblings.length > 0 ? siblings : [named],
        allowOverCapacity: params.allowOverCapacity ?? false,
      });
      const { classGroupId, overCapacity } = seat;

      const [enrollmentRow] = await tx
        .insert(enrollments)
        .values({
          id: enrollment.id,
          studentId: enrollment.studentId,
          classGroupId,
          // A new student starts in the class group's entry run (OOC-156).
          classGroupModuleId: entryModuleIdOf(classGroupId),
          planPriceId: enrollment.planPriceId,
          seatStatus: enrollment.seatStatus,
          origin: enrollment.origin,
          overCapacity,
        })
        .returning();

      if (!enrollmentRow) {
        throw new Error("Insert into enrollments returned no row");
      }

      const [paymentRow] = await tx
        .insert(payments)
        .values({
          id: payment.id,
          enrollmentId: payment.enrollmentId,
          idempotencyKey: payment.idempotencyKey,
          status: payment.status,
          method: payment.method,
          methodDetail: payment.methodDetail,
          amountCents: payment.amountCents,
          operationNumber: payment.operationNumber,
        })
        .returning();

      if (!paymentRow) {
        throw new Error("Insert into payments returned no row");
      }

      // A monthly plan's payment buys the module the student enters (OOC-86).
      await recordMonthlyEntryModules(tx, paymentRow.id, [enrollmentRow.id]);

      // Filled the moment the payment exists, as the checkout does: from
      // here the relay offers the file to the OCR ladder.
      await tx
        .update(receiptUploads)
        .set({ paymentId: paymentRow.id, updatedAt: sql`now()` })
        .where(eq(receiptUploads.id, receipt.id));

      // A seat taken from the waitlist closes the student's place in the
      // queue in the same transaction (OOC-35) — the queue never shows
      // somebody who is already in. Both the class group named and the one
      // the seat landed in: queued on one hour, seated by its sibling.
      await tx
        .update(waitlistEntries)
        .set({ leftAt: sql`now()`, leftReason: "enrolled", updatedAt: sql`now()` })
        .where(
          and(
            inArray(waitlistEntries.classGroupId, [...new Set([named, classGroupId])]),
            eq(waitlistEntries.studentId, enrollment.studentId),
            isNull(waitlistEntries.leftAt),
          ),
        );

      // Same transaction as the enrollment: the e-mail exists exactly when
      // the enrollment it talks about does (apps/api/CLAUDE.md, outbox).
      await insertOutboxEmails(tx, params.notifications);

      return {
        enrollment: new Enrollment({
          id: enrollmentRow.id,
          studentId: enrollmentRow.studentId,
          classGroupId: enrollmentRow.classGroupId,
          planPriceId: enrollmentRow.planPriceId,
          seatStatus: enrollmentRow.seatStatus as SeatStatus,
          origin: enrollmentRow.origin as EnrollmentOrigin,
          overCapacity: enrollmentRow.overCapacity,
        }),
        payment: new Payment({
          id: paymentRow.id,
          enrollmentId: enrollmentRow.id,
          idempotencyKey: paymentRow.idempotencyKey,
          status: paymentRow.status as PaymentStatus,
          method: paymentRow.method as PaymentMethod,
          methodDetail: paymentRow.methodDetail,
          amountCents: paymentRow.amountCents,
          operationNumber: paymentRow.operationNumber,
        }),
      };
    });
  }
}
