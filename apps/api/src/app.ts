import { randomUUID } from "node:crypto";
import fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import errorHandlerPlugin from "@/infra/plugins/errorHandler.js";
import authorizationPlugin from "@/infra/plugins/authorization.js";
import clientIpPlugin from "@/infra/plugins/clientIp.js";
import rateLimitPlugin from "@/infra/plugins/rateLimit.js";
import swaggerPlugin from "@/infra/plugins/swagger.js";
import { mergeAuthIntoSwagger } from "@/infra/plugins/authSwagger.js";
import { rootRoute } from "@/http/RootRoute.js";
import { healthCheckRoute } from "@/http/HealthCheckRoute.js";
import { registerAuthRoutes } from "@/http/auth/AuthCatchAllRoute.js";
import { portalSignInRoute } from "@/http/portal/PortalSignInRoute.js";
import { requestPortalPasswordResetRoute } from "@/http/portal/RequestPortalPasswordResetRoute.js";
import { getPortalAccessTokenRoute, completePortalAccessTokenRoute } from "@/http/portal/PortalAccessTokenRoutes.js";
import { getPortalMeRoute } from "@/http/portal/GetPortalMeRoute.js";
import { getPortalOverviewRoute } from "@/http/portal/GetPortalOverviewRoute.js";
import { acceptGuardianConsentRoute } from "@/http/portal/AcceptGuardianConsentRoute.js";
import { updateOwnPhoneRoute } from "@/http/portal/UpdateOwnPhoneRoute.js";
import {
  getSurveyMetricsRoute,
  getSurveySettingsRoute,
  listPortalSurveysRoute,
  submitPortalSurveyRoute,
  updateSurveySettingsRoute,
} from "@/http/survey/StudentSurveyRoutes.js";
import { getPortalPushRoute, subscribePortalPushRoute, unsubscribePortalPushRoute } from "@/http/portal/PortalPushRoutes.js";
import { getPortalPaymentReceiptRoute } from "@/http/portal/GetPortalPaymentReceiptRoute.js";
import { registerStudentRoute } from "@/http/student/RegisterStudentRoute.js";
import { exportStudentsRoute } from "@/http/student/ExportStudentsRoute.js";
import { listStudentsRoute } from "@/http/student/ListStudentsRoute.js";
import { searchStudentsRoute } from "@/http/student/SearchStudentsRoute.js";
import { getStudentRoute } from "@/http/student/GetStudentRoute.js";
import { updateStudentRoute } from "@/http/student/UpdateStudentRoute.js";
import { listTeachersRoute } from "@/http/teacher/ListTeachersRoute.js";
import { getTeacherRoute } from "@/http/teacher/GetTeacherRoute.js";
import { listOwnClassGroupsRoute } from "@/http/teaching/ListOwnClassGroupsRoute.js";
import { getOwnClassGroupRoute } from "@/http/teaching/GetOwnClassGroupRoute.js";
import { listOwnClassGroupStudentsRoute } from "@/http/teaching/ListOwnClassGroupStudentsRoute.js";
import {
  listOwnClassGroupGradesRoute,
  recordOwnClassGroupGradesRoute,
} from "@/http/teaching/OwnClassGroupGradesRoutes.js";
import {
  correctClassGroupGradeRoute,
  listClassGroupGradesRoute,
  recordClassGroupGradesRoute,
} from "@/http/teaching/ClassGroupGradesRoutes.js";
import { getTeachingSummaryRoute } from "@/http/teaching/GetTeachingSummaryRoute.js";
import {
  downloadGradeRegisterRecordRoute,
  downloadOwnGradeRegisterRecordRoute,
  listGradeRegisterRecordsRoute,
  listOwnGradeRegisterRecordsRoute,
} from "@/http/teaching/GradeRegisterRecordRoutes.js";
import { downloadOwnSupervisionReportRoute, listOwnSupervisionReportsRoute } from "@/http/teaching/OwnSupervisionReportRoutes.js";
import {
  confirmGradeRegisterRoute,
  editOwnClassGroupGradeRoute,
  getOwnGradeRegisterRoute,
  listClassGroupGradeRegistersRoute,
  listGradeRegistersRoute,
  listOwnGradeRegistersRoute,
  returnGradeRegisterRoute,
  submitOwnGradeRegisterRoute,
} from "@/http/teaching/GradeRegisterRoutes.js";
import { registerTeacherRoute } from "@/http/teacher/RegisterTeacherRoute.js";
import { completeTeacherOnboardingRoute } from "@/http/teaching/CompleteTeacherOnboardingRoute.js";
import { updateTeacherRoute } from "@/http/teacher/UpdateTeacherRoute.js";
import {
  createClassroomAccountRoute,
  listClassroomAccountsRoute,
  ownClassroomAccessRoute,
  retireClassroomAccountRoute,
  revealClassroomAccountPasswordRoute,
  updateClassroomAccountRoute,
} from "@/http/teacher/ClassroomAccountRoutes.js";
import { updateTeacherAvailabilityRoute } from "@/http/teacher/UpdateTeacherAvailabilityRoute.js";
import { setTeacherRosterStatusRoute } from "@/http/teacher/SetTeacherRosterStatusRoute.js";
import { generateTeacherContractRoute } from "@/http/teacher/GenerateTeacherContractRoute.js";
import { getDocumentTemplateRoute } from "@/http/document/GetDocumentTemplateRoute.js";
import { saveDocumentTemplateDraftRoute } from "@/http/document/SaveDocumentTemplateDraftRoute.js";
import { previewDocumentTemplateRoute } from "@/http/document/PreviewDocumentTemplateRoute.js";
import { publishDocumentTemplateRoute } from "@/http/document/PublishDocumentTemplateRoute.js";
import { regenerateTeacherContractRoute } from "@/http/teacher/RegenerateTeacherContractRoute.js";
import { issueCertificateBatchRoute, previewCertificateBatchRoute } from "@/http/issuedDocument/CertificateBatchRoutes.js";
import {
  downloadIssuedDocumentRoute,
  listStudentIssuedDocumentsRoute,
  revokeIssuedDocumentRoute,
} from "@/http/issuedDocument/IssuedDocumentRoutes.js";
import { verifyIssuedDocumentRoute } from "@/http/issuedDocument/VerifyIssuedDocumentRoute.js";
import { fileComplaintRoute } from "@/http/complaint/FileComplaintRoute.js";
import {
  answerComplaintRoute,
  complaintInboxSummaryRoute,
  getComplaintRoute,
  listComplaintsRoute,
  listStudentComplaintsRoute,
  takeComplaintRoute,
} from "@/http/complaint/ComplaintInboxRoutes.js";
import {
  correctSupervisionRoute,
  getSupervisionFormRoute,
  getSupervisionRoute,
  listAllSupervisionsRoute,
  listOwnSupervisionsRoute,
  listSupervisableRunsRoute,
  recordSupervisionRoute,
  retireSupervisionRoute,
} from "@/http/supervision/SupervisionRoutes.js";
import {
  getAllSupervisionAgendaRoute,
  getOwnSupervisionAgendaRoute,
  getSupervisionSettingsRoute,
  listSupervisionTeachersRoute,
  updateSupervisionSettingsRoute,
} from "@/http/supervision/SupervisionAgendaRoutes.js";
import {
  correctIncidentRoute,
  createIncidentTypeRoute,
  getIncidentRoute,
  listAllIncidentsRoute,
  listIncidentTypesRoute,
  listOwnIncidentsRoute,
  recordIncidentRoute,
  retireIncidentRoute,
  retireIncidentTypeRoute,
  updateIncidentTypeRoute,
} from "@/http/supervision/SupervisionIncidentRoutes.js";
import {
  adjustRiskLevelRoute,
  closeRiskMonthRoute,
  getRiskMonthRoute,
  getRiskRulesRoute,
  listRiskAdjustmentsRoute,
  listRiskIncidentsRoute,
  updateRiskRulesRoute,
} from "@/http/supervision/SupervisionRiskRoutes.js";
import {
  getMetricsMonthRoute,
  getMetricsSettingsRoute,
  getMonthAnalysisRoute,
  getMyMetricsRoute,
  listSupervisorSupervisionsRoute,
  updateMetricsSettingsRoute,
  updateMonthAnalysisRoute,
} from "@/http/supervision/SupervisionMetricsRoutes.js";
import {
  createReportTopicRoute,
  downloadSupervisionReportRoute,
  generateSupervisionReportsRoute,
  sendSupervisionReportProofRoute,
  sendSupervisionReportRoute,
  sendSupervisionReportsRoute,
  listReportTopicsRoute,
  listSupervisionReportsRoute,
  regenerateSupervisionReportRoute,
  retireReportTopicRoute,
  updateReportTopicRoute,
} from "@/http/supervision/SupervisionReportRoutes.js";
import {
  changeSupervisionAssignmentsRoute,
  listSupervisionAssignmentsRoute,
  listSupervisorsRoute,
} from "@/http/supervision/SupervisionAssignmentRoutes.js";
import {
  downloadPortalIssuedDocumentRoute,
  listPortalIssuedDocumentsRoute,
} from "@/http/issuedDocument/PortalIssuedDocumentRoutes.js";
import { openTeacherContractRoute } from "@/http/teacher/OpenTeacherContractRoute.js";
import { saveGuardianRoute } from "@/http/student/SaveGuardianRoute.js";
import { listStudentActivityRoute } from "@/http/student/ListStudentActivityRoute.js";
import { listStudentPaymentsRoute } from "@/http/student/ListStudentPaymentsRoute.js";
import { issuePortalAccessRoute } from "@/http/student/IssuePortalAccessRoute.js";
import { createManualEnrollmentRoute } from "@/http/enrollment/CreateManualEnrollmentRoute.js";
import { listEnrollmentMoveTargetsRoute, moveEnrollmentRoute } from "@/http/enrollment/MoveEnrollmentRoutes.js";
import { transferEnrollmentRoute } from "@/http/enrollment/TransferEnrollmentRoute.js";
import {
  freezeEnrollmentRoute,
  listFreezeReturnRunsRoute,
  returnFromFreezeRoute,
} from "@/http/enrollment/FreezeEnrollmentRoutes.js";
import { requestManualReceiptUploadRoute } from "@/http/enrollment/RequestManualReceiptUploadRoute.js";
import { confirmManualReceiptUploadRoute } from "@/http/enrollment/ConfirmManualReceiptUploadRoute.js";
import { listPaymentsRoute } from "@/http/payment/ListPaymentsRoute.js";
import { listPaymentReviewQueueRoute } from "@/http/payment/ListPaymentReviewQueueRoute.js";
import { getDashboardSummaryRoute } from "@/http/dashboard/GetDashboardSummaryRoute.js";
import { getReportRoute } from "@/http/report/GetReportRoute.js";
import { getPaymentReceiptRoute } from "@/http/payment/GetPaymentReceiptRoute.js";
import { approvePaymentRoute, rejectPaymentRoute } from "@/http/payment/SettlePaymentRoute.js";
import { rereadPaymentReceiptRoute } from "@/http/payment/RereadPaymentReceiptRoute.js";
import {
  confirmProcedureReceiptUploadRoute,
  openProcedureRequestRoute,
  requestProcedureReceiptUploadRoute,
  submitProcedurePaymentRoute,
} from "@/http/procedure/PortalProcedureRoutes.js";
import { listProcedurePricesRoute, setProcedurePriceRoute } from "@/http/procedure/ProcedurePriceRoutes.js";
import {
  confirmMonthlyReceiptUploadRoute,
  requestMonthlyReceiptUploadRoute,
  submitMonthlyPaymentRoute,
} from "@/http/monthly/PortalMonthlyRoutes.js";
import {
  confirmAttachmentUploadRoute,
  downloadAttachmentRoute,
  listAttachmentsRoute,
  removeAttachmentRoute,
  requestAttachmentUploadRoute,
} from "@/http/attachment/AttachmentRoutes.js";
import {
  confirmPortalAttachmentUploadRoute,
  downloadPortalAttachmentRoute,
  listPortalAttachmentsRoute,
  requestPortalAttachmentUploadRoute,
} from "@/http/attachment/PortalAttachmentRoutes.js";
import { listEnrollmentsRoute } from "@/http/enrollment/ListEnrollmentsRoute.js";
import { submitPublicEnrollmentRoute, submitPublicLotRoute } from "@/http/enrollment/SubmitPublicEnrollmentRoute.js";
import { claimSeatHoldRoute } from "@/http/enrollment/ClaimSeatHoldRoute.js";
import { releaseSeatHoldRoute } from "@/http/enrollment/ReleaseSeatHoldRoute.js";
import { requestReceiptUploadRoute } from "@/http/enrollment/RequestReceiptUploadRoute.js";
import { confirmReceiptUploadRoute } from "@/http/enrollment/ConfirmReceiptUploadRoute.js";
import { sendEmailVerificationRoute } from "@/http/enrollment/SendEmailVerificationRoute.js";
import { brevoWebhookRoute } from "@/http/notification/BrevoWebhookRoute.js";
import { confirmEmailVerificationRoute } from "@/http/enrollment/ConfirmEmailVerificationRoute.js";
import { listOpenClassGroupsRoute } from "@/http/catalog/ListOpenClassGroupsRoute.js";
import { getPublicCatalogRoute } from "@/http/catalog/GetPublicCatalogRoute.js";
import { retireCatalogEntryRoute } from "@/http/catalog/RetireCatalogEntryRoute.js";
import { deleteClassGroupsRoute } from "@/http/catalog/DeleteClassGroupsRoute.js";
import { restoreCatalogEntryRoute } from "@/http/catalog/RestoreCatalogEntryRoute.js";
import { getCatalogEntryStateRoute } from "@/http/catalog/GetCatalogEntryStateRoute.js";
import { listCoursesRoute } from "@/http/catalog/ListCoursesRoute.js";
import { listAssessmentSchemesRoute } from "@/http/teaching/ListAssessmentSchemesRoute.js";
import { getCourseRoute } from "@/http/catalog/GetCourseRoute.js";
import { createCourseRoute } from "@/http/catalog/CreateCourseRoute.js";
import { duplicateCourseRoute } from "@/http/catalog/DuplicateCourseRoute.js";
import { updateCourseRoute } from "@/http/catalog/UpdateCourseRoute.js";
import { updateCourseOptionsRoute } from "@/http/catalog/UpdateCourseOptionsRoute.js";
import { createPlanRoute } from "@/http/catalog/CreatePlanRoute.js";
import { renamePlanRoute } from "@/http/catalog/RenamePlanRoute.js";
import {
  createLanguageRoute,
  listLanguagesRoute,
  renameLanguageRoute,
  retireLanguageRoute,
} from "@/http/catalog/LanguageRoutes.js";
import { schedulePlanPriceRoute } from "@/http/catalog/SchedulePlanPriceRoute.js";
import { listPeriodsRoute } from "@/http/catalog/ListPeriodsRoute.js";
import { createPeriodRoute } from "@/http/catalog/CreatePeriodRoute.js";
import { updatePeriodRoute } from "@/http/catalog/UpdatePeriodRoute.js";
import { duplicatePeriodRoute } from "@/http/catalog/DuplicatePeriodRoute.js";
import { listClassGroupsRoute } from "@/http/catalog/ListClassGroupsRoute.js";
import { countAlmostFullClassGroupsRoute } from "@/http/catalog/CountAlmostFullClassGroupsRoute.js";
import { getClassGroupRoute } from "@/http/catalog/GetClassGroupRoute.js";
import { createClassGroupRoute } from "@/http/catalog/CreateClassGroupRoute.js";
import { updateClassGroupRoute } from "@/http/catalog/UpdateClassGroupRoute.js";
import {
  applyProgressionRoute,
  previewProgressionRoute,
} from "@/http/teaching/ProgressionRoutes.js";
import {
  addClassGroupModuleRoute,
  retireClassGroupModuleRoute,
  updateClassGroupModuleRoute,
} from "@/http/catalog/ClassGroupModuleRoutes.js";
import { listTeacherOptionsRoute } from "@/http/catalog/ListTeacherOptionsRoute.js";
import { advanceClassGroupStatusRoute } from "@/http/catalog/AdvanceClassGroupStatusRoute.js";
import { getClassGroupRosterRoute } from "@/http/catalog/GetClassGroupRosterRoute.js";
import { getClassGroupMonthlyRoute } from "@/http/catalog/GetClassGroupMonthlyRoute.js";
import { listWaitlistRoute } from "@/http/catalog/ListWaitlistRoute.js";
import { joinWaitlistRoute } from "@/http/catalog/JoinWaitlistRoute.js";
import { leaveWaitlistRoute } from "@/http/catalog/LeaveWaitlistRoute.js";
import { getCurrentStaffRoute } from "@/http/identity/GetCurrentStaffRoute.js";
import { getOwnPasswordRoute } from "@/http/identity/GetOwnPasswordRoute.js";
import { changeOwnPasswordRoute } from "@/http/identity/ChangeOwnPasswordRoute.js";
import { setOwnPreferredLocaleRoute } from "@/http/identity/SetOwnPreferredLocaleRoute.js";
import { getOwnMfaRoute } from "@/http/identity/GetOwnMfaRoute.js";
import { startOwnMfaEnrollmentRoute } from "@/http/identity/StartOwnMfaEnrollmentRoute.js";
import { confirmOwnMfaEnrollmentRoute } from "@/http/identity/ConfirmOwnMfaEnrollmentRoute.js";
import { regenerateOwnRecoveryCodesRoute } from "@/http/identity/RegenerateOwnRecoveryCodesRoute.js";
import { disableOwnMfaRoute } from "@/http/identity/DisableOwnMfaRoute.js";
import { forgetOwnTrustedBrowsersRoute } from "@/http/identity/ForgetOwnTrustedBrowsersRoute.js";
import { listStaffRoute } from "@/http/identity/ListStaffRoute.js";
import { listStaffRoleChangesRoute } from "@/http/identity/ListStaffRoleChangesRoute.js";
import {
  createStaffProfileRoute,
  listStaffProfilesRoute,
  retireStaffProfileRoute,
  updateStaffProfileRoute,
} from "@/http/identity/StaffProfileRoutes.js";
import { exportAuditLogRoute } from "@/http/audit/ExportAuditLogRoute.js";
import { listEmailFlowsRoute } from "@/http/email/ListEmailFlowsRoute.js";
import { getEmailFlowRoute } from "@/http/email/GetEmailFlowRoute.js";
import { previewEmailFlowRoute } from "@/http/email/PreviewEmailFlowRoute.js";
import { sendEmailProofRoute } from "@/http/email/SendEmailProofRoute.js";
import {
  getEmailTemplateRoute,
  previewEmailTemplateRoute,
  publishEmailTemplateRoute,
  saveEmailTemplateDraftRoute,
} from "@/http/email/EmailTemplateRoutes.js";
import { listAuditActorsRoute } from "@/http/audit/ListAuditActorsRoute.js";
import { listAuditLogRoute } from "@/http/audit/ListAuditLogRoute.js";
import { listEmailDeliveriesRoute } from "@/http/notification/ListEmailDeliveriesRoute.js";
import { resendEmailDeliveryRoute } from "@/http/notification/ResendEmailDeliveryRoute.js";
import { createStaffInviteRoute } from "@/http/identity/CreateStaffInviteRoute.js";
import { renewStaffInviteRoute } from "@/http/identity/RenewStaffInviteRoute.js";
import { cancelStaffInviteRoute } from "@/http/identity/CancelStaffInviteRoute.js";
import { listInvitableTeachersRoute } from "@/http/identity/ListInvitableTeachersRoute.js";
import { getStaffInviteRoute } from "@/http/identity/GetStaffInviteRoute.js";
import { completeStaffInviteRoute } from "@/http/identity/CompleteStaffInviteRoute.js";
import { promoteStaffRoleRoute } from "@/http/identity/PromoteStaffRoleRoute.js";
import { removeStaffAccessRoute } from "@/http/identity/RemoveStaffAccessRoute.js";
import { restoreStaffAccessRoute } from "@/http/identity/RestoreStaffAccessRoute.js";
import { retireStaffAccountRoute } from "@/http/identity/RetireStaffAccountRoute.js";
import { createStaffPasswordResetRoute } from "@/http/identity/CreateStaffPasswordResetRoute.js";
import { renewStaffPasswordResetRoute } from "@/http/identity/RenewStaffPasswordResetRoute.js";
import { cancelStaffPasswordResetRoute } from "@/http/identity/CancelStaffPasswordResetRoute.js";
import { getStaffPasswordResetRoute } from "@/http/identity/GetStaffPasswordResetRoute.js";
import { completeStaffPasswordResetRoute } from "@/http/identity/CompleteStaffPasswordResetRoute.js";
import { requestStaffPasswordResetRoute } from "@/http/identity/RequestStaffPasswordResetRoute.js";
import { getFeatureFlagStateRoute } from "@/http/platform/GetFeatureFlagStateRoute.js";
import { listFeatureFlagsRoute } from "@/http/platform/ListFeatureFlagsRoute.js";
import { setFeatureFlagRoute } from "@/http/platform/SetFeatureFlagRoute.js";
import {
  discardBackupRestoreRoute,
  getBackupsRoute,
  requestBackupRestoreRoute,
} from "@/http/platform/BackupRestoreRoutes.js";
import {
  createDemoAccessRoute,
  listDemoAccessesRoute,
  revokeDemoAccessRoute,
} from "@/http/platform/DemoAccessRoutes.js";
import { getPlatformSettingsRoute } from "@/http/platform/GetPlatformSettingsRoute.js";
import { updatePlatformSettingsRoute } from "@/http/platform/UpdatePlatformSettingsRoute.js";
import { container } from "@/container.js";

export async function buildApp(): Promise<FastifyInstance> {
  const app = fastify({ loggerInstance: container.logger, genReqId: () => randomUUID() });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(errorHandlerPlugin);

  if (!container.production) {
    await app.register(swaggerPlugin);
    await mergeAuthIntoSwagger(app, container.auth);
  }

  // Registered after swagger-ui — its own /docs routes are added during
  // swaggerPlugin's registration above and must not go through the
  // deny-by-default onRoute check below (CLAUDE.md §6 targets application
  // routes; the swagger UI's internal routes aren't built via RouteBuilder
  // and are dev-only in the first place, container.production gated above).
  // Same reasoning for the rate limit's onRoute check. Order matters below:
  // the client IP is resolved first, per-IP limits run before the session
  // lookup in authorization (a burst never reaches the database).
  await app.register(clientIpPlugin, { proxySecret: container.config.API_PROXY_SECRET });
  await app.register(rateLimitPlugin, { limiter: container.edge.rateLimiter });
  await app.register(authorizationPlugin);

  app.after(() => {
    const provider = app.withTypeProvider<ZodTypeProvider>();

    // common routes
    provider.route(rootRoute);
    provider.route(healthCheckRoute);

    // auth routes
    registerAuthRoutes(app, container.auth, {
      trustedBrowsers: container.identity.trustedBrowserGate,
      auditLog: container.identity.auditLogRepository,
    });

    // api routes, prefixed with /api/v1
    provider.register(
      (instance, _opts, done) => {
        instance.withTypeProvider<ZodTypeProvider>().route(portalSignInRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestPortalPasswordResetRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPortalAccessTokenRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(completePortalAccessTokenRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPortalMeRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPortalOverviewRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(acceptGuardianConsentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateOwnPhoneRoute);
        // The students' survey of their teacher (OOC-165).
        instance.withTypeProvider<ZodTypeProvider>().route(listPortalSurveysRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(submitPortalSurveyRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPortalPushRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(subscribePortalPushRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(unsubscribePortalPushRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPortalPaymentReceiptRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(registerStudentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStudentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(exportStudentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(searchStudentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getStudentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateStudentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(saveGuardianRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStudentActivityRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStudentPaymentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(issuePortalAccessRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listTeachersRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getTeacherRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(registerTeacherRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(completeTeacherOnboardingRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateTeacherRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateTeacherAvailabilityRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(setTeacherRosterStatusRoute);
        // The shared Classroom logins (OOC-196).
        instance.withTypeProvider<ZodTypeProvider>().route(listClassroomAccountsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createClassroomAccountRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateClassroomAccountRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireClassroomAccountRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(revealClassroomAccountPasswordRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(ownClassroomAccessRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(generateTeacherContractRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getDocumentTemplateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(saveDocumentTemplateDraftRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(previewDocumentTemplateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(publishDocumentTemplateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(regenerateTeacherContractRoute);
        // Issued documents (OOC-33): the certificate batch, and printing.
        instance.withTypeProvider<ZodTypeProvider>().route(previewCertificateBatchRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(issueCertificateBatchRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStudentIssuedDocumentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadIssuedDocumentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(revokeIssuedDocumentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(verifyIssuedDocumentRoute);
        // The complaints book's public form (OOC-63).
        instance.withTypeProvider<ZodTypeProvider>().route(fileComplaintRoute);
        // The team's inbox of the complaints book (OOC-58).
        instance.withTypeProvider<ZodTypeProvider>().route(listComplaintsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(complaintInboxSummaryRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getComplaintRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(takeComplaintRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(answerComplaintRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStudentComplaintsRoute);
        // Class supervision (OOC-168).
        instance.withTypeProvider<ZodTypeProvider>().route(getSupervisionFormRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listSupervisableRunsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(recordSupervisionRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnSupervisionsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listAllSupervisionsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getSupervisionRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(correctSupervisionRoute);
        // Supervision assignments (OOC-169).
        instance.withTypeProvider<ZodTypeProvider>().route(listSupervisorsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listSupervisionAssignmentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(changeSupervisionAssignmentsRoute);
        // The supervisor's day (OOC-172).
        instance.withTypeProvider<ZodTypeProvider>().route(retireSupervisionRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getOwnSupervisionAgendaRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getAllSupervisionAgendaRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getSupervisionSettingsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateSupervisionSettingsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listSupervisionTeachersRoute);
        // Supervision incidents (OOC-173).
        instance.withTypeProvider<ZodTypeProvider>().route(listIncidentTypesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createIncidentTypeRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateIncidentTypeRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireIncidentTypeRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(recordIncidentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnIncidentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listAllIncidentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getIncidentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(correctIncidentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireIncidentRoute);
        // Supervision risk pyramid (OOC-214).
        instance.withTypeProvider<ZodTypeProvider>().route(getRiskMonthRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(adjustRiskLevelRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listRiskAdjustmentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listRiskIncidentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(closeRiskMonthRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getRiskRulesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateRiskRulesRoute);
        // Supervision metrics panel (OOC-175).
        instance.withTypeProvider<ZodTypeProvider>().route(getMetricsMonthRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listSupervisorSupervisionsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getMyMetricsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getMonthAnalysisRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateMonthAnalysisRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getMetricsSettingsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateMetricsSettingsRoute);
        // The students' survey in the metrics panel (OOC-165).
        instance.withTypeProvider<ZodTypeProvider>().route(getSurveyMetricsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getSurveySettingsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateSurveySettingsRoute);
        // Monthly teacher reports (OOC-174).
        instance.withTypeProvider<ZodTypeProvider>().route(listSupervisionReportsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(generateSupervisionReportsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(regenerateSupervisionReportRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadSupervisionReportRoute);
        // Sending them by e-mail (OOC-177).
        instance.withTypeProvider<ZodTypeProvider>().route(sendSupervisionReportsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(sendSupervisionReportRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(sendSupervisionReportProofRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listReportTopicsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createReportTopicRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateReportTopicRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireReportTopicRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listPortalIssuedDocumentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadPortalIssuedDocumentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(openTeacherContractRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnClassGroupsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getOwnClassGroupRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnClassGroupStudentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnClassGroupGradesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(recordOwnClassGroupGradesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listClassGroupGradesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(recordClassGroupGradesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(correctClassGroupGradeRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(editOwnClassGroupGradeRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getOwnGradeRegisterRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(submitOwnGradeRegisterRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnGradeRegistersRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listClassGroupGradeRegistersRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listGradeRegistersRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(returnGradeRegisterRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmGradeRegisterRoute);
        // The teacher's acta de notas (OOC-176).
        instance.withTypeProvider<ZodTypeProvider>().route(listGradeRegisterRecordsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadGradeRegisterRecordRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnGradeRegisterRecordsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadOwnGradeRegisterRecordRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOwnSupervisionReportsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadOwnSupervisionReportRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getTeachingSummaryRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createManualEnrollmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listEnrollmentMoveTargetsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(moveEnrollmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(transferEnrollmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(freezeEnrollmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listFreezeReturnRunsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(returnFromFreezeRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestManualReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmManualReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listEnrollmentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listPaymentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listPaymentReviewQueueRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getDashboardSummaryRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getReportRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPaymentReceiptRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(approvePaymentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(rejectPaymentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(rereadPaymentReceiptRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(openProcedureRequestRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestProcedureReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmProcedureReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(submitProcedurePaymentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestMonthlyReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmMonthlyReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(submitMonthlyPaymentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listProcedurePricesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(setProcedurePriceRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listAttachmentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestAttachmentUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmAttachmentUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadAttachmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(removeAttachmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listPortalAttachmentsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestPortalAttachmentUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmPortalAttachmentUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(downloadPortalAttachmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(submitPublicEnrollmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(submitPublicLotRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(claimSeatHoldRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(releaseSeatHoldRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmReceiptUploadRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(sendEmailVerificationRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmEmailVerificationRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(brevoWebhookRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listOpenClassGroupsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPublicCatalogRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireCatalogEntryRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(deleteClassGroupsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(restoreCatalogEntryRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getCatalogEntryStateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listCoursesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listAssessmentSchemesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getCourseRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createCourseRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(duplicateCourseRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateCourseRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateCourseOptionsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createPlanRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(renamePlanRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listLanguagesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createLanguageRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(renameLanguageRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireLanguageRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(schedulePlanPriceRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listPeriodsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createPeriodRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updatePeriodRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(duplicatePeriodRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listClassGroupsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(countAlmostFullClassGroupsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getClassGroupRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createClassGroupRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateClassGroupRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(addClassGroupModuleRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateClassGroupModuleRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireClassGroupModuleRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(previewProgressionRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(applyProgressionRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listTeacherOptionsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(advanceClassGroupStatusRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getClassGroupRosterRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getClassGroupMonthlyRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listWaitlistRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(joinWaitlistRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(leaveWaitlistRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getCurrentStaffRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getOwnPasswordRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(changeOwnPasswordRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(setOwnPreferredLocaleRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getOwnMfaRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(startOwnMfaEnrollmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(confirmOwnMfaEnrollmentRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(regenerateOwnRecoveryCodesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(disableOwnMfaRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(forgetOwnTrustedBrowsersRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStaffRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStaffRoleChangesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listStaffProfilesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createStaffProfileRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updateStaffProfileRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireStaffProfileRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listAuditLogRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listAuditActorsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(exportAuditLogRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listEmailFlowsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getEmailFlowRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(previewEmailFlowRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(sendEmailProofRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getEmailTemplateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(saveEmailTemplateDraftRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(previewEmailTemplateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(publishEmailTemplateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listEmailDeliveriesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(resendEmailDeliveryRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createStaffInviteRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(renewStaffInviteRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(cancelStaffInviteRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listInvitableTeachersRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getStaffInviteRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(completeStaffInviteRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(promoteStaffRoleRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(removeStaffAccessRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(retireStaffAccountRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(restoreStaffAccessRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createStaffPasswordResetRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(renewStaffPasswordResetRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(cancelStaffPasswordResetRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getStaffPasswordResetRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(completeStaffPasswordResetRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestStaffPasswordResetRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getFeatureFlagStateRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listFeatureFlagsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(setFeatureFlagRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getBackupsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(requestBackupRestoreRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(listDemoAccessesRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(createDemoAccessRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(revokeDemoAccessRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(discardBackupRestoreRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(getPlatformSettingsRoute);
        instance.withTypeProvider<ZodTypeProvider>().route(updatePlatformSettingsRoute);
        done();
      },
      { prefix: "/api/v1" },
    );
  });

  await app.ready();

  return app;
}
