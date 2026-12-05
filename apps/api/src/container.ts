import { DrizzleStudentSurveyRepository } from "@/infra/persistence/survey/DrizzleStudentSurveyRepository.js";
import { DrizzleEmailTemplateRepository } from "@/infra/persistence/notification/DrizzleEmailTemplateRepository.js";
import type { OutboxAttachmentResolver, PublishedEmailWording } from "@/workers/deliverOutboxEmail.js";
import { emailTemplateChecker } from "@/http/email/emailTemplateChecker.js";
import type { FastifyBaseLogger } from "fastify";
import {
  GetSurveyMetricsUseCase,
  GetSurveyRulesUseCase,
  ListPortalSurveysUseCase,
  SendSurveyInvitationsUseCase,
  SubmitSurveyAnswerUseCase,
  UpdateSurveyRulesUseCase,
  AttachmentAccess,
  FileComplaintUseCase,
  CorrectSupervisionUseCase,
  ChangeSupervisionAssignmentsUseCase,
  AdjustRiskLevelUseCase,
  CloseRiskMonthUseCase,
  CorrectIncidentUseCase,
  CreateIncidentTypeUseCase,
  GetIncidentUseCase,
  GetRiskMonthUseCase,
  GetMetricsMonthUseCase,
  GetMetricsSettingsUseCase,
  GetMonthAnalysisUseCase,
  GetMyMetricsUseCase,
  ListSupervisorSupervisionsUseCase,
  UpdateMetricsSettingsUseCase,
  UpdateMonthAnalysisUseCase,
  ListSupervisionReportsUseCase,
  GenerateSupervisionReportsUseCase,
  RegenerateSupervisionReportUseCase,
  SendSupervisionReportProofUseCase,
  SendSupervisionReportUseCase,
  SendSupervisionReportsUseCase,
  GetSupervisionReportUseCase,
  GetOwnSupervisionReportUseCase,
  ListOwnSupervisionReportsUseCase,
  ListReportTopicsUseCase,
  CreateReportTopicUseCase,
  UpdateReportTopicUseCase,
  RetireReportTopicUseCase,
  type ModuleLabels,
  GetRiskRulesUseCase,
  ListIncidentTypesUseCase,
  ListIncidentsUseCase,
  ListRiskAdjustmentsUseCase,
  ListRiskIncidentsUseCase,
  RecordIncidentUseCase,
  RetireIncidentTypeUseCase,
  RetireIncidentUseCase,
  UpdateIncidentTypeUseCase,
  UpdateRiskRulesUseCase,
  GetSupervisionAgendaUseCase,
  GetSupervisionBlocksUseCase,
  ListSupervisionTeachersUseCase,
  RetireSupervisionUseCase,
  UpdateSupervisionBlocksUseCase,
  ListAssignableRunsUseCase,
  ListSupervisorsUseCase,
  type CanSupervise,
  GetCurrentSupervisionFormUseCase,
  GetSupervisionUseCase,
  ListSupervisableModuleRunsUseCase,
  ListSupervisionsUseCase,
  RecordSupervisionUseCase,
  AnswerComplaintUseCase,
  ComplaintInboxSummaryUseCase,
  GetComplaintUseCase,
  ListComplaintsUseCase,
  ListStudentComplaintsUseCase,
  TakeComplaintUseCase,
  ConfirmAttachmentUploadUseCase,
  ExpirePendingAttachmentsUseCase,
  ListAttachmentsUseCase,
  OpenAttachmentUseCase,
  RemoveAttachmentUseCase,
  RequestAttachmentUploadUseCase,
  CancelStaffInviteUseCase,
  ClaimSeatHoldUseCase,
  SendEmailVerificationCodeUseCase,
  CancelStaffPasswordResetUseCase,
  ChangeOwnPasswordUseCase,
  StartOwnMfaEnrollmentUseCase,
  ConfirmOwnMfaEnrollmentUseCase,
  RegenerateOwnRecoveryCodesUseCase,
  DisableOwnMfaUseCase,
  ForgetOwnTrustedBrowsersUseCase,
  type IStaffSecondFactor,
  type IStaffTrustedBrowsers,
  CompletePortalAccessUseCase,
  CompleteStaffInviteUseCase,
  CompleteStaffPasswordResetUseCase,
  ConfirmEmailVerificationUseCase,
  ConfirmProcedureReceiptUploadUseCase,
  ConfirmManualReceiptUploadUseCase,
  ConfirmReceiptUploadUseCase,
  OpenProcedureRequestUseCase,
  FreezeEnrollmentUseCase,
  ListReturnRunsUseCase,
  ReturnFromFreezeUseCase,
  SendFreezeReengagementUseCase,
  SendCourseEndingRenewalUseCase,
  RequestMonthlyReceiptUploadUseCase,
  ConfirmMonthlyReceiptUploadUseCase,
  SubmitMonthlyPaymentUseCase,
  RequestProcedureReceiptUploadUseCase,
  SetProcedurePriceUseCase,
  SubmitProcedurePaymentUseCase,
  CreateCourseUseCase,
  DuplicateCourseUseCase,
  CreateAcademicPeriodUseCase,
  UpdateAcademicPeriodUseCase,
  DuplicateClassGroupsUseCase,
  CreateClassGroupUseCase,
  UpdateClassGroupUseCase,
  AddClassGroupModuleUseCase,
  ApplyProgressionUseCase,
  PreviewProgressionUseCase,
  UpdateClassGroupModuleUseCase,
  RetireClassGroupModuleUseCase,
  AdvanceClassGroupStatusUseCase,
  IssuePortalAccessUseCase,
  ResendFailedEmailUseCase,
  ListOwnClassGroupGradesUseCase,
  EditOwnClassGroupGradeUseCase,
  GetOwnGradeRegisterUseCase,
  SubmitOwnGradeRegisterUseCase,
  ListOwnGradeRegistersUseCase,
  ListClassGroupGradeRegistersUseCase,
  ListGradeRegistersUseCase,
  ReturnGradeRegisterUseCase,
  ConfirmGradeRegisterUseCase,
  RecordOwnClassGroupGradesUseCase,
  ListClassGroupGradesUseCase,
  RecordClassGroupGradesUseCase,
  CorrectClassGroupGradeUseCase,
  ListAssessmentSchemesUseCase,
  SendEmailProofUseCase,
  JoinWaitlistUseCase,
  LeaveWaitlistUseCase,
  CreateManualEnrollmentUseCase,
  MoveEnrollmentUseCase,
  TransferEnrollmentUseCase,
  CreatePlanUseCase,
  CreateStaffInviteUseCase,
  CreateStaffPasswordResetUseCase,
  ExpireSeatHoldsUseCase,
  PromoteUserRoleUseCase,
  CreateStaffProfileUseCase,
  UpdateStaffProfileUseCase,
  RetireStaffProfileUseCase,
  RegisterStudentUseCase,
  RegisterTeacherUseCase,
  CreateClassroomAccountUseCase,
  UpdateClassroomAccountUseCase,
  RetireClassroomAccountUseCase,
  RevealClassroomAccountPasswordUseCase,
  GetOwnClassroomAccessUseCase,
  CompleteTeacherOnboardingUseCase,
  SetTeacherRosterStatusUseCase,
  SaveDocumentTemplateDraftUseCase,
  PublishDocumentTemplateUseCase,
  GetEmailTemplateUseCase,
  SaveEmailTemplateDraftUseCase,
  PublishEmailTemplateUseCase,
  GetEmailTemplateDraftCopyUseCase,
  OpenTeacherContractUseCase,
  UpdateTeacherAvailabilityUseCase,
  UpdateTeacherUseCase,
  ListOwnClassGroupsUseCase,
  GetOwnClassGroupUseCase,
  ListOwnClassGroupStudentsUseCase,
  GetTeachingSummaryUseCase,
  UpdateStudentUseCase,
  SaveGuardianUseCase,
  AcceptGuardianConsentUseCase,
  UpdateOwnPhoneUseCase,
  RenamePlanUseCase,
  ReleaseSeatHoldUseCase,
  RequestPortalPasswordResetUseCase,
  RequestManualReceiptUploadUseCase,
  RequestReceiptUploadUseCase,
  ResolvePortalSignInEmailUseCase,
  ScreenReceiptUploadUseCase,
  RetireCatalogEntryUseCase,
  DeleteClassGroupsUseCase,
  GetCatalogEntryStateUseCase,
  CreateLanguageUseCase,
  RenameLanguageUseCase,
  RetireLanguageUseCase,
  SettlePaymentUseCase,
  RequestReceiptRereadUseCase,
  RemoveStaffAccessUseCase,
  RenewStaffInviteUseCase,
  RenewStaffPasswordResetUseCase,
  RequestStaffPasswordResetUseCase,
  RestoreCatalogEntryUseCase,
  RestoreStaffAccessUseCase,
  RetireStaffAccountUseCase,
  SchedulePlanPriceUseCase,
  SetFeatureFlagOverrideUseCase,
  CreateDemoAccessUseCase,
  RevokeDemoAccessUseCase,
  GetBackupsOverviewUseCase,
  RequestBackupRestoreUseCase,
  DiscardBackupRestoreUseCase,
  RunNextBackupRestoreUseCase,
  type BackupRestoreCapabilities,
  SubmitPublicEnrollmentUseCase,
  UpdatePlatformSettingsUseCase,
  ValidateReceiptUseCase,
  UpdateCourseUseCase,
  type IAuditLogRepository,
  type ICatalogEntryRepository,
  type ICourseRepository,
  type IAcademicPeriodRepository,
  type IClassGroupRepository,
  type IWaitlistRepository,
  type ICurrentSessionPort,
  type IEnrollmentRepository,
  type IFeatureFlagOverrideRepository,
  type IFreshAuthVerifier,
  type IGuardianRepository,
  type IPlanPriceLookup,
  type IPlanRepository,
  type IPlatformSettingsRepository,
  type IDocumentTemplateRepository,
  type IPortalAccessRepository,
  type IPublicEnrollmentRepository,
  type IReceiptExtractionRepository,
  type IReceiptRereadRepository,
  type IProcedureRepository,
  type IReceiptUploadRepository,
  type IEmailVerificationRepository,
  type ISeatHoldRepository,
  type IStaffAccessRepository,
  type IStaffAccountProvisioner,
  type IStaffInviteRepository,
  type IStaffPasswordResetRepository,
  type IStaffPasswordSetter,
  type IStaffUserLookup,
  type IStudentRepository,
  type ITeacherRepository,
  type ITeachingReader,
  type IUserRoleRepository,
  type IUserPreferenceRepository,
} from "@ooc/domain";
import { loadConfig, type Config } from "./config.js";
import { createLogger } from "./infra/logger.js";
import type { Redis } from "ioredis";
import { createEdgeRedis } from "./infra/edge/createEdgeRedis.js";
import { RedisRateLimiter, type RateLimiter } from "./infra/edge/RedisRateLimiter.js";
import { RedisIdempotencyCache, type IdempotencyCache } from "./infra/edge/RedisIdempotencyCache.js";
import { TurnstileCaptchaVerifier, type CaptchaVerifier } from "./infra/edge/TurnstileCaptchaVerifier.js";
import { createAuth, type Auth } from "./infra/auth/betterAuth.js";
import { BetterAuthCurrentSessionPort } from "./infra/identity/BetterAuthCurrentSessionPort.js";
import { DrizzleStaffProfileRepository } from "./infra/identity/DrizzleStaffProfileRepository.js";
import { StaffAccessRegistry } from "./infra/identity/StaffAccessRegistry.js";
import { BetterAuthFreshAuthVerifier } from "./infra/identity/BetterAuthFreshAuthVerifier.js";
import { BetterAuthStaffSecondFactor } from "./infra/identity/BetterAuthStaffSecondFactor.js";
import { OutboxTwoFactorCodeSender } from "./infra/auth/OutboxTwoFactorCodeSender.js";
import { recoveryCodeCipher } from "./infra/auth/recoveryCodes.js";
import { PortalLinkBuilder } from "./infra/identity/PortalLinkBuilder.js";
import { BackofficeInviteLinkBuilder } from "./infra/identity/BackofficeInviteLinkBuilder.js";
import { BackofficePasswordResetLinkBuilder } from "./infra/identity/BackofficePasswordResetLinkBuilder.js";
import { BetterAuthStaffAccountProvisioner } from "./infra/identity/BetterAuthStaffAccountProvisioner.js";
import { BetterAuthPortalPasswordSetter } from "./infra/identity/BetterAuthPortalPasswordSetter.js";
import { BetterAuthStaffPasswordSetter } from "./infra/identity/BetterAuthStaffPasswordSetter.js";
import { BetterAuthStaffSessionRevoker } from "./infra/identity/BetterAuthStaffSessionRevoker.js";
import { DrizzleStaffTrustedBrowsers, TrustedBrowserGate } from "./infra/auth/trustedBrowsers.js";
import { DrizzleAuditLogRepository } from "./infra/identity/DrizzleAuditLogRepository.js";
import { DrizzleStaffAccessRepository } from "./infra/identity/DrizzleStaffAccessRepository.js";
import { DrizzleStaffInviteRepository } from "./infra/identity/DrizzleStaffInviteRepository.js";
import { DrizzleStaffPasswordResetRepository } from "./infra/identity/DrizzleStaffPasswordResetRepository.js";
import { DrizzleStaffUserLookup } from "./infra/identity/DrizzleStaffUserLookup.js";
import { DrizzleUserRoleRepository } from "./infra/identity/DrizzleUserRoleRepository.js";
import { DrizzleUserPreferenceRepository } from "./infra/identity/DrizzleUserPreferenceRepository.js";
import { createDb, type Db } from "./infra/db/client.js";
import { DrizzlePortalAccessRepository } from "./infra/persistence/portal/DrizzlePortalAccessRepository.js";
import { DrizzleGuardianConsentRepository } from "./infra/persistence/portal/DrizzleGuardianConsentRepository.js";
import { DrizzlePortalProfileFileRepository } from "./infra/persistence/portal/DrizzlePortalProfileFileRepository.js";
import { DrizzleStudentRepository } from "./infra/persistence/student/DrizzleStudentRepository.js";
import { DrizzleGuardianRepository } from "./infra/persistence/student/DrizzleGuardianRepository.js";
import { DrizzleEnrollmentRepository } from "./infra/persistence/enrollment/DrizzleEnrollmentRepository.js";
import { DrizzleEnrollmentMoveRepository } from "./infra/persistence/enrollment/DrizzleEnrollmentMoveRepository.js";
import { ListMoveTargetsQuery } from "./infra/persistence/enrollment/ListMoveTargetsQuery.js";
import { DrizzleEnrollmentTransferRepository } from "./infra/persistence/enrollment/DrizzleEnrollmentTransferRepository.js";
import { DrizzlePublicEnrollmentRepository } from "./infra/persistence/enrollment/DrizzlePublicEnrollmentRepository.js";
import { DrizzlePlanPriceLookup } from "./infra/persistence/enrollment/DrizzlePlanPriceLookup.js";
import { DrizzleEmailVerificationRepository } from "./infra/persistence/enrollment/DrizzleEmailVerificationRepository.js";
import { ClassGroupAlmostFullAlert } from "@/infra/persistence/catalog/almostFullAlert.js";
import { DrizzleSeatHoldRepository } from "./infra/persistence/enrollment/DrizzleSeatHoldRepository.js";
import {
  DrizzleReceiptUploadRepository,
  type IReceiptNormalizationStore,
} from "./infra/persistence/enrollment/DrizzleReceiptUploadRepository.js";
import { DrizzleReceiptValidationRepository } from "./infra/persistence/enrollment/DrizzleReceiptValidationRepository.js";
import { DrizzleReceiptScreeningRepository } from "./infra/persistence/enrollment/DrizzleReceiptScreeningRepository.js";
import { DrizzleReceiptExtractionRepository } from "./infra/persistence/enrollment/DrizzleReceiptExtractionRepository.js";
import { createS3Client } from "./infra/storage/s3Client.js";
import { TigrisReceiptStorage } from "./infra/storage/TigrisReceiptStorage.js";
import { ReceiptObjectStore } from "./infra/storage/ReceiptObjectStore.js";
import { TemplateEngine } from "@ooc/templates";
import { DocumentTemplateCompiler } from "./documents/documentKinds.js";
import { DocumentPreviewService } from "./documents/DocumentPreviewService.js";
import { TeacherContractDocumentService } from "./documents/TeacherContractDocumentService.js";
import { WeasyPrintRenderer } from "./infra/pdf/WeasyPrintRenderer.js";
import { SupervisionReportAttachmentResolver } from "./documents/supervisionReport/SupervisionReportAttachmentResolver.js";
import { SupervisionReportPdf } from "./documents/supervisionReport/SupervisionReportPdf.js";
import documentCopy from "./documents/locales/es-PE.json" with { type: "json" };
import { DrizzleDocumentTemplateRepository } from "./infra/persistence/document/DrizzleDocumentTemplateRepository.js";
import { TigrisTeacherContractStorage } from "./infra/storage/TigrisTeacherContractStorage.js";
import { TigrisAttachmentStorage } from "./infra/storage/TigrisAttachmentStorage.js";
import {
  DrizzleAttachmentOwners,
  DrizzleAttachmentRepository,
} from "./infra/persistence/attachment/DrizzleAttachmentRepository.js";
import { ATTACHMENT_STAFF_POLICY } from "./http/attachment/attachmentRoles.js";
import { ListStudentsQuery } from "./infra/persistence/student/ListStudentsQuery.js";
import { GetStudentQuery } from "./infra/persistence/student/GetStudentQuery.js";
import { StudentEnrollmentHistoryQuery } from "./infra/persistence/student/StudentEnrollmentHistoryQuery.js";
import { StudentActivityQuery } from "./infra/persistence/student/StudentActivityQuery.js";
import { StudentPaymentsQuery } from "./infra/persistence/student/StudentPaymentsQuery.js";
import { DrizzleTeacherRepository } from "./infra/persistence/teacher/DrizzleTeacherRepository.js";
import { DrizzleTeacherContractRepository } from "./infra/persistence/teacher/DrizzleTeacherContractRepository.js";
import { ListTeachersQuery } from "./infra/persistence/teacher/ListTeachersQuery.js";
import { GetTeacherQuery } from "./infra/persistence/teacher/GetTeacherQuery.js";
import { ListTeacherOptionsQuery } from "./infra/persistence/teacher/ListTeacherOptionsQuery.js";
import { DrizzleClassroomAccountRepository } from "./infra/persistence/teacher/DrizzleClassroomAccountRepository.js";
import { ListClassroomAccountsQuery } from "./infra/persistence/teacher/ListClassroomAccountsQuery.js";
import { AesGcmCredentialCipher } from "./infra/crypto/AesGcmCredentialCipher.js";
import { ListInvitableTeachersQuery } from "./infra/persistence/identity/ListInvitableTeachersQuery.js";
import { DrizzleProcedureRepository } from "./infra/persistence/procedure/DrizzleProcedureRepository.js";
import { DrizzleEnrollmentFreezeRepository } from "./infra/persistence/enrollment/DrizzleEnrollmentFreezeRepository.js";
import { DrizzleFreezeReengagementRepository } from "./infra/persistence/enrollment/DrizzleFreezeReengagementRepository.js";
import { DrizzleCourseEndingRenewalRepository } from "./infra/persistence/enrollment/DrizzleCourseEndingRenewalRepository.js";
import { DrizzleMonthlyPaymentRepository } from "./infra/persistence/payment/DrizzleMonthlyPaymentRepository.js";
import { DrizzlePaymentSettlementRepository } from "./infra/persistence/payment/DrizzlePaymentSettlementRepository.js";
import {
  DrizzleReceiptRereadRepository,
  type IReceiptRereadRelayStore,
} from "./infra/persistence/payment/DrizzleReceiptRereadRepository.js";
import { ListPaymentsQuery } from "./infra/persistence/payment/ListPaymentsQuery.js";
import { ListPaymentReviewQueueQuery } from "./infra/persistence/payment/ListPaymentReviewQueueQuery.js";
import { DashboardSummaryQuery } from "./infra/persistence/dashboard/DashboardSummaryQuery.js";
import { ReportFactsRefresher } from "./infra/persistence/report/ReportFactsRefresher.js";
import { ReportQuery } from "./infra/persistence/report/ReportQuery.js";
import { PaymentReceiptImageQuery } from "./infra/persistence/payment/PaymentReceiptImageQuery.js";
import { StudentPortalQuery } from "./infra/persistence/portal/StudentPortalQuery.js";
import { ListEnrollmentsQuery } from "./infra/persistence/enrollment/ListEnrollmentsQuery.js";
import { ListOpenClassGroupsQuery } from "./infra/persistence/catalog/ListOpenClassGroupsQuery.js";
import { GetPublicCatalogQuery } from "./infra/persistence/catalog/GetPublicCatalogQuery.js";
import { DrizzleCatalogEntryRepository } from "./infra/persistence/catalog/DrizzleCatalogEntryRepository.js";
import { DrizzleClassGroupDeletionRepository } from "./infra/persistence/catalog/DrizzleClassGroupDeletionRepository.js";
import { DrizzleCourseRepository } from "./infra/persistence/catalog/DrizzleCourseRepository.js";
import { DrizzleLanguageRepository } from "./infra/persistence/catalog/DrizzleLanguageRepository.js";
import { ListLanguagesQuery } from "./infra/persistence/catalog/ListLanguagesQuery.js";
import { DrizzlePlanRepository } from "./infra/persistence/catalog/DrizzlePlanRepository.js";
import { ListCoursesQuery } from "./infra/persistence/catalog/ListCoursesQuery.js";
import { GetCourseQuery } from "./infra/persistence/catalog/GetCourseQuery.js";
import { DrizzleAcademicPeriodRepository } from "./infra/persistence/catalog/DrizzleAcademicPeriodRepository.js";
import { DrizzleProgressionRepository } from "@/infra/persistence/teaching/DrizzleProgressionRepository.js";
import { DrizzleClassGroupRepository } from "./infra/persistence/catalog/DrizzleClassGroupRepository.js";
import { DrizzleWaitlistRepository } from "./infra/persistence/catalog/DrizzleWaitlistRepository.js";
import { ListPeriodsQuery } from "./infra/persistence/catalog/ListPeriodsQuery.js";
import { CountAlmostFullClassGroupsQuery, ListClassGroupsQuery } from "./infra/persistence/catalog/ListClassGroupsQuery.js";
import { ListWaitlistQuery } from "./infra/persistence/catalog/ListWaitlistQuery.js";
import { ClassGroupRosterQuery } from "./infra/persistence/catalog/ClassGroupRosterQuery.js";
import { ClassGroupMonthlyQuery } from "./infra/persistence/catalog/ClassGroupMonthlyQuery.js";
import { DrizzleTeachingReader } from "./infra/persistence/teaching/DrizzleTeachingReader.js";
import { DrizzleGradeRepository } from "./infra/persistence/teaching/DrizzleGradeRepository.js";
import { DrizzleAssessmentSchemeRepository } from "./infra/persistence/teaching/DrizzleAssessmentSchemeRepository.js";
import { DrizzleGradeRegisterRepository } from "./infra/persistence/teaching/DrizzleGradeRegisterRepository.js";
import { ListStaffQuery } from "./infra/persistence/identity/ListStaffQuery.js";
import { ListStaffRoleChangesQuery } from "./infra/persistence/identity/ListStaffRoleChangesQuery.js";
import { AuditLogQuery } from "./infra/persistence/audit/AuditLogQuery.js";
import { EmailFlowCountsQuery } from "./infra/persistence/notification/EmailFlowCountsQuery.js";
import { EmailDeliveryQuery } from "./infra/persistence/notification/EmailDeliveryQuery.js";
import { DrizzleEmailResendRepository } from "./infra/persistence/notification/DrizzleEmailResendRepository.js";
import { DrizzleEmailProofRepository } from "./infra/persistence/notification/DrizzleEmailProofRepository.js";
import { GetPasswordChangedAtQuery } from "./infra/persistence/identity/GetPasswordChangedAtQuery.js";
import { DrizzleFeatureFlagOverrideRepository } from "./infra/persistence/platform/DrizzleFeatureFlagOverrideRepository.js";
import { DrizzleDemoAccessRepository } from "@/infra/persistence/platform/DrizzleDemoAccessRepository.js";
import { DrizzleBackupRestoreRepository } from "./infra/persistence/platform/DrizzleBackupRestoreRepository.js";
import { createBackupRestoreCapabilities } from "./infra/backup/createBackupRestoreCapabilities.js";
import { repositoryMigrationStamps } from "./infra/backup/migrationJournal.js";
import { DrizzlePlatformSettingsRepository } from "./infra/persistence/platform/DrizzlePlatformSettingsRepository.js";
import { DrizzleIssuedDocumentRepository } from "./infra/persistence/document/DrizzleIssuedDocumentRepository.js";
import { DrizzleComplaintRepository } from "./infra/persistence/complaint/DrizzleComplaintRepository.js";
import { DrizzleComplaintInboxRepository } from "./infra/persistence/complaint/DrizzleComplaintInboxRepository.js";
import { DrizzleSupervisionRepository } from "./infra/persistence/supervision/DrizzleSupervisionRepository.js";
import { DrizzleSupervisionIncidentRepository } from "./infra/persistence/supervision/DrizzleSupervisionIncidentRepository.js";
import { DrizzleSupervisionRiskRepository } from "./infra/persistence/supervision/DrizzleSupervisionRiskRepository.js";
import { DrizzleSupervisionMetricsRepository } from "./infra/persistence/supervision/DrizzleSupervisionMetricsRepository.js";
import { DrizzleSupervisionAssignmentRepository } from "./infra/persistence/supervision/DrizzleSupervisionAssignmentRepository.js";
import { DrizzleSupervisionReportRepository } from "./infra/persistence/supervision/DrizzleSupervisionReportRepository.js";
import { IssuedDocumentService } from "./documents/IssuedDocumentService.js";
import { GradeRegisterRecordService } from "./documents/GradeRegisterRecordService.js";
import { DrizzleGradeRegisterRecordRepository } from "./infra/persistence/teaching/DrizzleGradeRegisterRecordRepository.js";
import { DrizzleEnrollmentEmailContextLookup } from "./infra/persistence/enrollment/DrizzleEnrollmentEmailContextLookup.js";
import { DrizzlePaymentEmailContextLookup } from "./infra/persistence/enrollment/DrizzlePaymentEmailContextLookup.js";
import {
  DrizzleEmailDeliveryRepository,
  type IEmailDeliveryRecorder,
} from "./infra/persistence/notification/DrizzleEmailDeliveryRepository.js";
import { DrizzleOutboxRepository, type IOutboxStore } from "./infra/persistence/notification/DrizzleOutboxRepository.js";
import { createNotificationProvider } from "./infra/notification/createNotificationProvider.js";
import { AllowlistGuard, type NotificationProvider } from "@ooc/notifications";
import { DrizzlePushRepository } from "./infra/persistence/notification/DrizzlePushRepository.js";
import { createPushSender, type PushSender } from "./infra/push/WebPushSender.js";

export interface AppRepositories {
  /** The institution's issued documents (OOC-33). */
  issuedDocuments: DrizzleIssuedDocumentRepository;
  catalogEntry: ICatalogEntryRepository;
  course: ICourseRepository;
  academicPeriod: IAcademicPeriodRepository;
  classGroup: IClassGroupRepository;
  waitlist: IWaitlistRepository;
  plan: IPlanRepository;
  student: IStudentRepository;
  guardian: IGuardianRepository;
  teacher: ITeacherRepository;
  /** The docente portal's reads (OOC-82) — scoped by the usecases, not here. */
  teaching: ITeachingReader;
  enrollment: IEnrollmentRepository;
  publicEnrollment: IPublicEnrollmentRepository;
  seatHold: ISeatHoldRepository;
  emailVerification: IEmailVerificationRepository;
  /** Widened past the domain port: the normalize worker's own read/write
   * shape (`IReceiptNormalizationStore`) lives here too, the same way
   * `AppNotifications.outbox` is `IOutboxStore` rather than a domain port —
   * this is infra a worker consumes directly, not a usecase's dependency. */
  receiptUpload: IReceiptUploadRepository & IReceiptNormalizationStore;
  procedure: IProcedureRepository;
  /** Only the `receipt-extract` worker uses it (OOC-20). The extractor itself
   * is not in this container on purpose: routes load the container, and the
   * submit route must never import the AI module (apps/api/CLAUDE.md) —
   * index.ts builds it next to the workers. */
  receiptExtraction: IReceiptExtractionRepository;
  /** Re-reads asked for in Payments (Sessão 32): the request route and the
   * `receipt-reread` worker use the port, the relay the pending list. */
  receiptReread: IReceiptRereadRepository & IReceiptRereadRelayStore;
  planPriceLookup: IPlanPriceLookup;
  portalAccess: IPortalAccessRepository;
  staffInvite: IStaffInviteRepository;
  staffPasswordReset: IStaffPasswordResetRepository;
  featureFlagOverride: IFeatureFlagOverrideRepository;
  platformSettings: IPlatformSettingsRepository;
  /** Editable document templates (OOC-123): drafts and published versions. */
  templates: IDocumentTemplateRepository;
}

export interface AppUseCases {
  /** The students' survey of their teacher (OOC-165). */
  survey: {
    listPortal: ListPortalSurveysUseCase;
    submit: SubmitSurveyAnswerUseCase;
    /** Run by the `student-survey` worker, never a route. */
    sendInvitations: SendSurveyInvitationsUseCase;
    metrics: GetSurveyMetricsUseCase;
    settings: GetSurveyRulesUseCase;
    updateSettings: UpdateSurveyRulesUseCase;
  };
  /** The complaints book's public form (OOC-63). */
  complaint: {
    file: FileComplaintUseCase;
    /** The team's inbox (OOC-58). */
    list: ListComplaintsUseCase;
    summary: ComplaintInboxSummaryUseCase;
    get: GetComplaintUseCase;
    listForStudent: ListStudentComplaintsUseCase;
    take: TakeComplaintUseCase;
    answer: AnswerComplaintUseCase;
  };
  /** Class supervision (OOC-168): the form, the runs a supervisor may pick, and the supervisions. */
  supervision: {
    form: GetCurrentSupervisionFormUseCase;
    runs: ListSupervisableModuleRunsUseCase;
    record: RecordSupervisionUseCase;
    list: ListSupervisionsUseCase;
    get: GetSupervisionUseCase;
    correct: CorrectSupervisionUseCase;
    /** The supervisor's day (OOC-172). */
    agenda: GetSupervisionAgendaUseCase;
    blocks: GetSupervisionBlocksUseCase;
    updateBlocks: UpdateSupervisionBlocksUseCase;
    retire: RetireSupervisionUseCase;
    teachers: ListSupervisionTeachersUseCase;
    /** Incidents and their types (OOC-173). */
    incidents: {
      types: ListIncidentTypesUseCase;
      createType: CreateIncidentTypeUseCase;
      updateType: UpdateIncidentTypeUseCase;
      retireType: RetireIncidentTypeUseCase;
      record: RecordIncidentUseCase;
      get: GetIncidentUseCase;
      correct: CorrectIncidentUseCase;
      retire: RetireIncidentUseCase;
      list: ListIncidentsUseCase;
    };
    /** The monthly risk pyramid (OOC-214). */
    risk: {
      month: GetRiskMonthUseCase;
      adjust: AdjustRiskLevelUseCase;
      adjustments: ListRiskAdjustmentsUseCase;
      incidents: ListRiskIncidentsUseCase;
      close: CloseRiskMonthUseCase;
      rules: GetRiskRulesUseCase;
      updateRules: UpdateRiskRulesUseCase;
    };
    /** The monthly metrics panel (OOC-175). */
    metrics: {
      month: GetMetricsMonthUseCase;
      supervisor: ListSupervisorSupervisionsUseCase;
      mine: GetMyMetricsUseCase;
      analysis: GetMonthAnalysisUseCase;
      updateAnalysis: UpdateMonthAnalysisUseCase;
      settings: GetMetricsSettingsUseCase;
      updateSettings: UpdateMetricsSettingsUseCase;
    };
    /** The monthly teacher reports and their topics (OOC-174). */
    reports: {
      list: ListSupervisionReportsUseCase;
      generate: GenerateSupervisionReportsUseCase;
      regenerate: RegenerateSupervisionReportUseCase;
      get: GetSupervisionReportUseCase;
      /** The teacher's own sent reports, on the portal (OOC-178). */
      listOwn: ListOwnSupervisionReportsUseCase;
      getOwn: GetOwnSupervisionReportUseCase;
      /** Sending them by e-mail (OOC-177). */
      send: SendSupervisionReportsUseCase;
      sendOne: SendSupervisionReportUseCase;
      sendProof: SendSupervisionReportProofUseCase;
      topics: ListReportTopicsUseCase;
      createTopic: CreateReportTopicUseCase;
      updateTopic: UpdateReportTopicUseCase;
      retireTopic: RetireReportTopicUseCase;
    };
    /** Who supervises which module run (OOC-169). */
    assignments: {
      supervisors: ListSupervisorsUseCase;
      runs: ListAssignableRunsUseCase;
      change: ChangeSupervisionAssignmentsUseCase;
    };
  };
  teacher: {
    register: RegisterTeacherUseCase;
    update: UpdateTeacherUseCase;
    completeOnboarding: CompleteTeacherOnboardingUseCase;
    updateAvailability: UpdateTeacherAvailabilityUseCase;
    setRosterStatus: SetTeacherRosterStatusUseCase;
    openContract: OpenTeacherContractUseCase;
  };
  /** The shared Classroom logins (OOC-196). */
  classroomAccount: {
    create: CreateClassroomAccountUseCase;
    update: UpdateClassroomAccountUseCase;
    retire: RetireClassroomAccountUseCase;
    revealPassword: RevealClassroomAccountPasswordUseCase;
    getOwnAccess: GetOwnClassroomAccessUseCase;
  };
  /** The docente portal: every read scoped by the session's account (OOC-82). */
  teaching: {
    listOwnClassGroups: ListOwnClassGroupsUseCase;
    getOwnClassGroup: GetOwnClassGroupUseCase;
    listOwnClassGroupStudents: ListOwnClassGroupStudentsUseCase;
    listOwnClassGroupGrades: ListOwnClassGroupGradesUseCase;
    recordOwnClassGroupGrades: RecordOwnClassGroupGradesUseCase;
    /** The grade register (OOC-180): the teacher's edit, its open register, sending it to review. */
    editOwnClassGroupGrade: EditOwnClassGroupGradeUseCase;
    getOwnGradeRegister: GetOwnGradeRegisterUseCase;
    submitOwnGradeRegister: SubmitOwnGradeRegisterUseCase;
    listOwnGradeRegisters: ListOwnGradeRegistersUseCase;
    /** Coordination's side of the register: read, return, confirm. */
    listClassGroupGradeRegisters: ListClassGroupGradeRegistersUseCase;
    listGradeRegisters: ListGradeRegistersUseCase;
    returnGradeRegister: ReturnGradeRegisterUseCase;
    confirmGradeRegister: ConfirmGradeRegisterUseCase;
    summary: GetTeachingSummaryUseCase;
    /** The academic supervision's side of the grades, any class group (OOC-102). */
    listClassGroupGrades: ListClassGroupGradesUseCase;
    recordClassGroupGrades: RecordClassGroupGradesUseCase;
    correctClassGroupGrade: CorrectClassGroupGradeUseCase;
    listAssessmentSchemes: ListAssessmentSchemesUseCase;
    previewProgression: PreviewProgressionUseCase;
    applyProgression: ApplyProgressionUseCase;
  };
  student: {
    register: RegisterStudentUseCase;
    update: UpdateStudentUseCase;
    saveGuardian: SaveGuardianUseCase;
    acceptGuardianConsent: AcceptGuardianConsentUseCase;
    updateOwnPhone: UpdateOwnPhoneUseCase;
  };
  enrollment: {
    createManual: CreateManualEnrollmentUseCase;
    move: MoveEnrollmentUseCase;
    transfer: TransferEnrollmentUseCase;
    freeze: FreezeEnrollmentUseCase;
    listReturnRuns: ListReturnRunsUseCase;
    returnFromFreeze: ReturnFromFreezeUseCase;
    /** Run by the `freeze-reengagement` worker, never a route. */
    sendFreezeReengagement: SendFreezeReengagementUseCase;
    /** Run by the `course-ending-renewal` worker, never a route. */
    sendCourseEndingRenewal: SendCourseEndingRenewalUseCase;
    submitPublic: SubmitPublicEnrollmentUseCase;
    claimSeatHold: ClaimSeatHoldUseCase;
    releaseSeatHold: ReleaseSeatHoldUseCase;
    expireSeatHolds: ExpireSeatHoldsUseCase;
    requestReceiptUpload: RequestReceiptUploadUseCase;
    confirmReceiptUpload: ConfirmReceiptUploadUseCase;
    requestManualReceiptUpload: RequestManualReceiptUploadUseCase;
    confirmManualReceiptUpload: ConfirmManualReceiptUploadUseCase;
    sendEmailVerification: SendEmailVerificationCodeUseCase;
    confirmEmailVerification: ConfirmEmailVerificationUseCase;
    /** Run by the `receipt-screen` worker, never a route (OOC-22). */
    screenReceiptUpload: ScreenReceiptUploadUseCase;
    /** Run by the `receipt-validate` worker, never a route (OOC-21). Pure
     * comparison — no AI module, so it may live in the container. */
    validateReceipt: ValidateReceiptUseCase;
  };
  /** Files sent to the platform (OOC-143): one bucket, keyed by id. */
  attachment: {
    list: ListAttachmentsUseCase;
    requestUpload: RequestAttachmentUploadUseCase;
    confirmUpload: ConfirmAttachmentUploadUseCase;
    open: OpenAttachmentUseCase;
    remove: RemoveAttachmentUseCase;
    /** Run by the `attachment-sweep` worker, never a route. */
    expirePending: ExpirePendingAttachmentsUseCase;
  };
  monthly: {
    requestReceiptUpload: RequestMonthlyReceiptUploadUseCase;
    confirmReceiptUpload: ConfirmMonthlyReceiptUploadUseCase;
    submitPayment: SubmitMonthlyPaymentUseCase;
  };
  procedure: {
    openRequest: OpenProcedureRequestUseCase;
    requestReceiptUpload: RequestProcedureReceiptUploadUseCase;
    confirmReceiptUpload: ConfirmProcedureReceiptUploadUseCase;
    submitPayment: SubmitProcedurePaymentUseCase;
    setPrice: SetProcedurePriceUseCase;
  };
  payment: {
    settlePayment: SettlePaymentUseCase;
    requestReceiptReread: RequestReceiptRereadUseCase;
  };
  document: {
    saveDraft: SaveDocumentTemplateDraftUseCase;
    publish: PublishDocumentTemplateUseCase;
  };
  staff: {
    promoteRole: PromoteUserRoleUseCase;
    createProfile: CreateStaffProfileUseCase;
    updateProfile: UpdateStaffProfileUseCase;
    retireProfile: RetireStaffProfileUseCase;
    createInvite: CreateStaffInviteUseCase;
    renewInvite: RenewStaffInviteUseCase;
    cancelInvite: CancelStaffInviteUseCase;
    completeInvite: CompleteStaffInviteUseCase;
    removeAccess: RemoveStaffAccessUseCase;
    restoreAccess: RestoreStaffAccessUseCase;
    retireAccount: RetireStaffAccountUseCase;
    createPasswordReset: CreateStaffPasswordResetUseCase;
    renewPasswordReset: RenewStaffPasswordResetUseCase;
    cancelPasswordReset: CancelStaffPasswordResetUseCase;
    completePasswordReset: CompleteStaffPasswordResetUseCase;
    requestPasswordReset: RequestStaffPasswordResetUseCase;
    changeOwnPassword: ChangeOwnPasswordUseCase;
    startOwnMfaEnrollment: StartOwnMfaEnrollmentUseCase;
    confirmOwnMfaEnrollment: ConfirmOwnMfaEnrollmentUseCase;
    regenerateOwnRecoveryCodes: RegenerateOwnRecoveryCodesUseCase;
    disableOwnMfa: DisableOwnMfaUseCase;
    forgetOwnTrustedBrowsers: ForgetOwnTrustedBrowsersUseCase;
  };
  portal: {
    resolveSignInEmail: ResolvePortalSignInEmailUseCase;
    requestPasswordReset: RequestPortalPasswordResetUseCase;
    completeAccess: CompletePortalAccessUseCase;
    issueAccess: IssuePortalAccessUseCase;
  };
  emails: {
    resendDelivery: ResendFailedEmailUseCase;
    sendProof: SendEmailProofUseCase;
    getTemplate: GetEmailTemplateUseCase;
    saveTemplateDraft: SaveEmailTemplateDraftUseCase;
    publishTemplate: PublishEmailTemplateUseCase;
    templateDraftCopy: GetEmailTemplateDraftCopyUseCase;
  };
  platform: {
    setFeatureFlag: SetFeatureFlagOverrideUseCase;
    updateSettings: UpdatePlatformSettingsUseCase;
    /** The owners' backups (OOC-153). */
    backups: {
      capabilities: BackupRestoreCapabilities;
      overview: GetBackupsOverviewUseCase;
      request: RequestBackupRestoreUseCase;
      discard: DiscardBackupRestoreUseCase;
      runNext: RunNextBackupRestoreUseCase;
    };
    /** The owners' demo accesses (28/11/2026). */
    demo: {
      repository: DrizzleDemoAccessRepository;
      create: CreateDemoAccessUseCase;
      revoke: RevokeDemoAccessUseCase;
    };
  };
  catalog: {
    retire: RetireCatalogEntryUseCase;
    deleteClassGroups: DeleteClassGroupsUseCase;
    restore: RestoreCatalogEntryUseCase;
    getState: GetCatalogEntryStateUseCase;
    createCourse: CreateCourseUseCase;
    duplicateCourse: DuplicateCourseUseCase;
    createLanguage: CreateLanguageUseCase;
    renameLanguage: RenameLanguageUseCase;
    retireLanguage: RetireLanguageUseCase;
    updateCourse: UpdateCourseUseCase;
    createPlan: CreatePlanUseCase;
    renamePlan: RenamePlanUseCase;
    schedulePlanPrice: SchedulePlanPriceUseCase;
    createPeriod: CreateAcademicPeriodUseCase;
    updatePeriod: UpdateAcademicPeriodUseCase;
    duplicatePeriod: DuplicateClassGroupsUseCase;
    createClassGroup: CreateClassGroupUseCase;
    updateClassGroup: UpdateClassGroupUseCase;
    addClassGroupModule: AddClassGroupModuleUseCase;
    updateClassGroupModule: UpdateClassGroupModuleUseCase;
    retireClassGroupModule: RetireClassGroupModuleUseCase;
    advanceClassGroupStatus: AdvanceClassGroupStatusUseCase;
    joinWaitlist: JoinWaitlistUseCase;
    leaveWaitlist: LeaveWaitlistUseCase;
  };
}

export interface AppQueries {
  listStudents: ListStudentsQuery;
  listEnrollments: ListEnrollmentsQuery;
  listPayments: ListPaymentsQuery;
  listPaymentReviewQueue: ListPaymentReviewQueueQuery;
  dashboardSummary: DashboardSummaryQuery;
  /** The reports screen (OOC-40), read from the nightly aggregation. */
  report: ReportQuery;
  paymentReceiptImage: PaymentReceiptImageQuery;
  getStudent: GetStudentQuery;
  studentPortal: StudentPortalQuery;
  studentEnrollmentHistory: StudentEnrollmentHistoryQuery;
  studentActivity: StudentActivityQuery;
  studentPayments: StudentPaymentsQuery;
  listTeachers: ListTeachersQuery;
  getTeacher: GetTeacherQuery;
  listTeacherOptions: ListTeacherOptionsQuery;
  /** The shared Classroom logins and who uses each (OOC-196) — never a password. */
  listClassroomAccounts: ListClassroomAccountsQuery;
  listInvitableTeachers: ListInvitableTeachersQuery;
  listOpenClassGroups: ListOpenClassGroupsQuery;
  listMoveTargets: ListMoveTargetsQuery;
  getPublicCatalog: GetPublicCatalogQuery;
  listCourses: ListCoursesQuery;
  listLanguages: ListLanguagesQuery;
  getCourse: GetCourseQuery;
  listPeriods: ListPeriodsQuery;
  listClassGroups: ListClassGroupsQuery;
  countAlmostFullClassGroups: CountAlmostFullClassGroupsQuery;
  listWaitlist: ListWaitlistQuery;
  classGroupRoster: ClassGroupRosterQuery;
  classGroupMonthly: ClassGroupMonthlyQuery;
  listStaff: ListStaffQuery;
  listStaffRoleChanges: ListStaffRoleChangesQuery;
  auditLog: AuditLogQuery;
  emailFlowCounts: EmailFlowCountsQuery;
  /** The published e-mail wording's version numbers (OOC-60), for the catalog. */
  emailTemplates: DrizzleEmailTemplateRepository;
  emailDeliveries: EmailDeliveryQuery;
  getPasswordChangedAt: GetPasswordChangedAtQuery;
}

export interface AppIdentity {
  currentSession: ICurrentSessionPort;
  /** What every cargo can do (OOC-183), in memory — the authorization hook asks it on every request. */
  staffAccess: StaffAccessRegistry;
  staffProfileRepository: DrizzleStaffProfileRepository;
  freshAuthVerifier: IFreshAuthVerifier;
  userRoleRepository: IUserRoleRepository;
  /** The account's own language (OOC-150), read and written by the session's id. */
  userPreferenceRepository: IUserPreferenceRepository;
  auditLogRepository: IAuditLogRepository;
  staffAccessRepository: IStaffAccessRepository;
  staffAccountProvisioner: IStaffAccountProvisioner;
  staffUserLookup: IStaffUserLookup;
  staffPasswordSetter: IStaffPasswordSetter;
  staffSecondFactor: IStaffSecondFactor;
  /** "Remember this browser" (OOC-154): how many, and the cargo check the auth catch-all asks. */
  staffTrustedBrowsers: IStaffTrustedBrowsers;
  trustedBrowserGate: TrustedBrowserGate;
}

/** What the e-mail workers need — the outbox and the (guarded) provider — and
 * where the provider's webhook reports back (OOC-91). */
export interface AppNotifications {
  outbox: IOutboxStore;
  /** The wording published in the backoffice (OOC-60), read by the send-email worker. */
  wording: PublishedEmailWording;
  /** Builds the file an outbox row refers to (OOC-177), read by the send-email worker. */
  attachments: OutboxAttachmentResolver;
  provider: NotificationProvider;
  delivery: IEmailDeliveryRecorder;
  /**
   * Push on the portal (OOC-51). `repository` is always there (the portal
   * routes forget a device even with push off); `sender` and `publicKey` are
   * null without the VAPID secrets, and then nothing is offered nor sent.
   */
  push: {
    repository: DrizzlePushRepository;
    sender: PushSender | null;
    publicKey: string | null;
    /** The e-mail allowlist, applied to pushes too (CLAUDE.md §6). */
    allows: (recipient: string) => boolean;
  };
}

/** What the receipt normalize worker needs — the raw bucket GET/PUT/DELETE
 * (OOC-19). Not `IReceiptStorage`: that port is scoped to the two
 * HTTP-facing usecases (mint a target, HEAD it), never to downloading or
 * writing bytes. */
export interface AppStorage {
  objectStore: ReceiptObjectStore;
}

/** Editable documents (OOC-123): the template engine, the HTML → PDF renderer and the preview. */
export interface AppDocuments {
  engine: TemplateEngine;
  compiler: DocumentTemplateCompiler;
  preview: DocumentPreviewService;
  /** The filled teacher contract, from the published template. */
  teacherContract: TeacherContractDocumentService;
  /** The constancia and the certificate (OOC-33): issued, previewed, printed. */
  issued: IssuedDocumentService;
  /** The teacher's acta de notas of an official grade register (OOC-176). */
  gradeRegisterRecords: GradeRegisterRecordService;
  /** The monthly teacher report's PDF (OOC-174), from its frozen data. */
  supervisionReports: SupervisionReportPdf;
}

/** The public-route protection (OOC-24): what stands between a burst of
 * requests and Postgres. On its own Redis connection — see createEdgeRedis. */
export interface AppEdge {
  redis: Redis;
  rateLimiter: RateLimiter;
  idempotency: IdempotencyCache;
  captcha: CaptchaVerifier;
}

export interface AppContainer {
  production: boolean;
  config: Config;
  logger: FastifyBaseLogger;
  auth: Auth;
  db: Db;
  identity: AppIdentity;
  notifications: AppNotifications;
  storage: AppStorage;
  documents: AppDocuments;
  /** Rebuilds the reports' aggregation (OOC-40) — the `report-refresh` worker, never a route. */
  reportFacts: ReportFactsRefresher;
  edge: AppEdge;
  repositories: AppRepositories;
  useCases: AppUseCases;
  queries: AppQueries;
}

function buildContainer(): AppContainer {
  const config = loadConfig();
  const logger = createLogger(config);

  // Persistence — ahead of auth: the second-factor code is e-mailed through
  // the outbox, so Better Auth needs the database handle to send it.
  const db = createDb(config);

  // Auth
  const auth = createAuth(config, { codeSender: new OutboxTwoFactorCodeSender(db) });
  const currentSession = new BetterAuthCurrentSessionPort(auth);
  const staffSecondFactor = new BetterAuthStaffSecondFactor(auth, db, recoveryCodeCipher(config.BETTER_AUTH_SECRET));

  // Public-route protection
  const edgeRedis = createEdgeRedis(config.REDIS_URL, logger);
  const edge: AppEdge = {
    redis: edgeRedis,
    rateLimiter: new RedisRateLimiter(edgeRedis, logger),
    idempotency: new RedisIdempotencyCache(edgeRedis, logger),
    captcha: new TurnstileCaptchaVerifier(config.TURNSTILE_SECRET_KEY, logger),
  };

  const freshAuthVerifier = new BetterAuthFreshAuthVerifier(db);

  // Repositories
  const studentRepository = new DrizzleStudentRepository(db);
  const guardianRepository = new DrizzleGuardianRepository(db);
  const teacherRepository = new DrizzleTeacherRepository(db);
  // OOC-216: every seat taken tells the team when it leaves the class group almost full.
  const almostFullAlert = new ClassGroupAlmostFullAlert(config.BACKOFFICE_PUBLIC_URL);
  const enrollmentRepository = new DrizzleEnrollmentRepository(db, almostFullAlert);
  const publicEnrollmentRepository = new DrizzlePublicEnrollmentRepository(db, almostFullAlert);
  const planPriceLookup = new DrizzlePlanPriceLookup(db);
  const seatHoldRepository = new DrizzleSeatHoldRepository(db, almostFullAlert);
  const emailVerificationRepository = new DrizzleEmailVerificationRepository(db);
  const receiptUploadRepository = new DrizzleReceiptUploadRepository(db);
  const receiptScreeningRepository = new DrizzleReceiptScreeningRepository(db);
  const receiptExtractionRepository = new DrizzleReceiptExtractionRepository(db);
  const receiptRereadRepository = new DrizzleReceiptRereadRepository(db);
  const platformSettingsRepository = new DrizzlePlatformSettingsRepository(db);
  const documentTemplateRepository = new DrizzleDocumentTemplateRepository(db);
  const userRoleRepository = new DrizzleUserRoleRepository(db);
  const userPreferenceRepository = new DrizzleUserPreferenceRepository(db);
  const auditLogRepository = new DrizzleAuditLogRepository(db);
  const staffInviteRepository = new DrizzleStaffInviteRepository(db);
  const staffAccessRepository = new DrizzleStaffAccessRepository(db);
  const staffAccountProvisioner = new BetterAuthStaffAccountProvisioner(db);
  const staffUserLookup = new DrizzleStaffUserLookup(db);
  const staffPasswordResetRepository = new DrizzleStaffPasswordResetRepository(db);
  const staffPasswordSetter = new BetterAuthStaffPasswordSetter(db);
  const staffSessionRevoker = new BetterAuthStaffSessionRevoker(auth, db);
  const featureFlagOverrideRepository = new DrizzleFeatureFlagOverrideRepository(db);
  const catalogEntryRepository = new DrizzleCatalogEntryRepository(db);
  const courseRepository = new DrizzleCourseRepository(db);
  const assessmentSchemeRepository = new DrizzleAssessmentSchemeRepository(db);
  const languageRepository = new DrizzleLanguageRepository(db);
  const planRepository = new DrizzlePlanRepository(db);
  const academicPeriodRepository = new DrizzleAcademicPeriodRepository(db);
  const classGroupRepository = new DrizzleClassGroupRepository(db, almostFullAlert);
  const progressionRepository = new DrizzleProgressionRepository(db);
  const waitlistRepository = new DrizzleWaitlistRepository(db);
  const enrollmentEmailContextLookup = new DrizzleEnrollmentEmailContextLookup(db);
  const paymentEmailContextLookup = new DrizzlePaymentEmailContextLookup(db, enrollmentEmailContextLookup);
  const paymentSettlementRepository = new DrizzlePaymentSettlementRepository(db);

  // Notifications
  const outboxRepository = new DrizzleOutboxRepository(db);
  const emailTemplateRepository = new DrizzleEmailTemplateRepository(db);
  const notificationProvider = createNotificationProvider(config, logger);
  const pushSender = createPushSender(config);
  // The guard's own matching, on a provider that is never called: the push
  // goes to a device, but who may receive it outside production is the same
  // list the e-mails obey.
  const pushRecipients = new AllowlistGuard(
    { sendEmail: () => Promise.reject(new Error("never sends")) },
    { enforce: config.NODE_ENV !== "production", allowlist: config.EMAIL_ALLOWLIST },
  );

  // Storage (Tigris/S3-compatible — OOC-19)
  const s3Client = createS3Client(config);
  const receiptStorage = new TigrisReceiptStorage(s3Client, config.BUCKET_NAME);
  const receiptObjectStore = new ReceiptObjectStore(s3Client, config.BUCKET_NAME);
  const teacherContractStorage = new TigrisTeacherContractStorage(s3Client, config.BUCKET_NAME);
  const attachmentStorage = new TigrisAttachmentStorage(s3Client, config.BUCKET_NAME);
  const teacherContractRepository = new DrizzleTeacherContractRepository(db);

  // Editable documents (OOC-123) and the issued ones (OOC-33)
  const issuedDocumentRepository = new DrizzleIssuedDocumentRepository(db);
  const templateEngine = new TemplateEngine();
  const documentCompiler = new DocumentTemplateCompiler(templateEngine);
  const documentPreview = new DocumentPreviewService(
    templateEngine,
    new WeasyPrintRenderer(),
    documentCompiler,
    documentTemplateRepository,
    teacherRepository,
  );

  // Use cases
  const registerStudent = new RegisterStudentUseCase(studentRepository, guardianRepository, auditLogRepository);
  const updateStudent = new UpdateStudentUseCase(studentRepository, guardianRepository, auditLogRepository);
  const saveGuardian = new SaveGuardianUseCase(studentRepository, guardianRepository, auditLogRepository);
  const acceptGuardianConsent = new AcceptGuardianConsentUseCase(new DrizzleGuardianConsentRepository(db), auditLogRepository);
  const updateOwnPhone = new UpdateOwnPhoneUseCase(new DrizzlePortalProfileFileRepository(db), studentRepository, auditLogRepository);
  const registerTeacher = new RegisterTeacherUseCase(teacherRepository, auditLogRepository, platformSettingsRepository);
  const updateTeacher = new UpdateTeacherUseCase(teacherRepository, auditLogRepository, platformSettingsRepository);
  const classroomAccountRepository = new DrizzleClassroomAccountRepository(db);
  const credentialCipher = new AesGcmCredentialCipher(config.BETTER_AUTH_SECRET);
  const completeTeacherOnboarding = new CompleteTeacherOnboardingUseCase(teacherRepository, auditLogRepository);
  const updateTeacherAvailability = new UpdateTeacherAvailabilityUseCase(teacherRepository, auditLogRepository);
  const freezeRepository = new DrizzleEnrollmentFreezeRepository(db, almostFullAlert);
  const moveEnrollment = new MoveEnrollmentUseCase(
    new DrizzleEnrollmentMoveRepository(db, almostFullAlert),
    planPriceLookup,
    auditLogRepository,
  );
  const createManualEnrollment = new CreateManualEnrollmentUseCase(
    enrollmentRepository,
    planPriceLookup,
    enrollmentEmailContextLookup,
    auditLogRepository,
  );
  const submitPublicEnrollment = new SubmitPublicEnrollmentUseCase(
    publicEnrollmentRepository,
    seatHoldRepository,
    receiptUploadRepository,
  );
  const claimSeatHold = new ClaimSeatHoldUseCase(seatHoldRepository, platformSettingsRepository);
  const releaseSeatHold = new ReleaseSeatHoldUseCase(seatHoldRepository);
  const expireSeatHolds = new ExpireSeatHoldsUseCase(seatHoldRepository);
  const requestReceiptUpload = new RequestReceiptUploadUseCase(
    seatHoldRepository,
    receiptUploadRepository,
    receiptStorage,
    config.RECEIPT_MAX_UPLOAD_BYTES,
  );
  const confirmReceiptUpload = new ConfirmReceiptUploadUseCase(receiptUploadRepository, receiptStorage);
  const requestManualReceiptUpload = new RequestManualReceiptUploadUseCase(
    receiptUploadRepository,
    receiptStorage,
    config.RECEIPT_MAX_UPLOAD_BYTES,
  );
  const confirmManualReceiptUpload = new ConfirmManualReceiptUploadUseCase(receiptUploadRepository, receiptStorage);
  const monthlyPaymentRepository = new DrizzleMonthlyPaymentRepository(db);
  const monthlyUseCases = {
    requestReceiptUpload: new RequestMonthlyReceiptUploadUseCase(
      monthlyPaymentRepository,
      receiptUploadRepository,
      receiptStorage,
      config.RECEIPT_MAX_UPLOAD_BYTES,
    ),
    confirmReceiptUpload: new ConfirmMonthlyReceiptUploadUseCase(monthlyPaymentRepository, receiptUploadRepository, receiptStorage),
    submitPayment: new SubmitMonthlyPaymentUseCase(monthlyPaymentRepository),
  };
  const procedureRepository = new DrizzleProcedureRepository(db);
  const procedureUseCases = {
    openRequest: new OpenProcedureRequestUseCase(procedureRepository),
    requestReceiptUpload: new RequestProcedureReceiptUploadUseCase(
      procedureRepository,
      receiptUploadRepository,
      receiptStorage,
      config.RECEIPT_MAX_UPLOAD_BYTES,
    ),
    confirmReceiptUpload: new ConfirmProcedureReceiptUploadUseCase(procedureRepository, receiptUploadRepository, receiptStorage),
    submitPayment: new SubmitProcedurePaymentUseCase(procedureRepository),
    setPrice: new SetProcedurePriceUseCase(procedureRepository),
  };
  const attachmentRepository = new DrizzleAttachmentRepository(db);
  const attachmentAccess = new AttachmentAccess(new DrizzleAttachmentOwners(db), ATTACHMENT_STAFF_POLICY);
  const attachmentUseCases = {
    list: new ListAttachmentsUseCase(attachmentRepository, attachmentAccess),
    requestUpload: new RequestAttachmentUploadUseCase(
      attachmentRepository,
      attachmentStorage,
      attachmentAccess,
      config.ATTACHMENT_MAX_UPLOAD_BYTES,
    ),
    confirmUpload: new ConfirmAttachmentUploadUseCase(
      attachmentRepository,
      attachmentStorage,
      attachmentAccess,
      auditLogRepository,
      config.ATTACHMENT_MAX_UPLOAD_BYTES,
    ),
    open: new OpenAttachmentUseCase(attachmentRepository, attachmentStorage, attachmentAccess, auditLogRepository),
    remove: new RemoveAttachmentUseCase(attachmentRepository, attachmentAccess, auditLogRepository),
    expirePending: new ExpirePendingAttachmentsUseCase(attachmentRepository, attachmentStorage),
  };
  const sendEmailVerification = new SendEmailVerificationCodeUseCase(emailVerificationRepository);
  const confirmEmailVerification = new ConfirmEmailVerificationUseCase(emailVerificationRepository);
  const screenReceiptUpload = new ScreenReceiptUploadUseCase(
    receiptScreeningRepository,
    enrollmentEmailContextLookup,
    paymentEmailContextLookup,
  );
  const staffProfileRepository = new DrizzleStaffProfileRepository(db);
  const staffAccess = new StaffAccessRegistry(
    () => staffProfileRepository.loadLive(),
    () => staffProfileRepository.retiredBoardRoles(),
  );
  const promoteRole = new PromoteUserRoleUseCase(
    freshAuthVerifier,
    userRoleRepository,
    auditLogRepository,
    staffProfileRepository,
  );
  const createProfile = new CreateStaffProfileUseCase(staffProfileRepository, auditLogRepository);
  const updateProfile = new UpdateStaffProfileUseCase(staffProfileRepository, auditLogRepository);
  const retireProfile = new RetireStaffProfileUseCase(staffProfileRepository, auditLogRepository);
  const staffDoorOrigins = {
    backoffice: config.BACKOFFICE_PUBLIC_URL,
    teacher: config.TEACHER_PUBLIC_URL ?? config.BACKOFFICE_PUBLIC_URL,
  };
  const createInvite = new CreateStaffInviteUseCase(
    staffUserLookup,
    staffInviteRepository,
    teacherRepository,
    auditLogRepository,
    new BackofficeInviteLinkBuilder(staffDoorOrigins),
    staffProfileRepository,
  );
  const renewInvite = new RenewStaffInviteUseCase(staffInviteRepository, auditLogRepository);
  const cancelInvite = new CancelStaffInviteUseCase(staffInviteRepository, auditLogRepository);
  const completeInvite = new CompleteStaffInviteUseCase(
    staffInviteRepository,
    staffAccountProvisioner,
    teacherRepository,
    auditLogRepository,
  );
  const removeAccess = new RemoveStaffAccessUseCase(staffAccessRepository, auditLogRepository);
  const restoreAccess = new RestoreStaffAccessUseCase(staffAccessRepository, teacherRepository, auditLogRepository);
  const retireAccount = new RetireStaffAccountUseCase(staffAccessRepository, auditLogRepository);
  const setTeacherRosterStatus = new SetTeacherRosterStatusUseCase(
    teacherRepository,
    staffAccessRepository,
    auditLogRepository,
  );
  const createPasswordReset = new CreateStaffPasswordResetUseCase(staffPasswordResetRepository, auditLogRepository);
  const renewPasswordReset = new RenewStaffPasswordResetUseCase(staffPasswordResetRepository);
  const cancelPasswordReset = new CancelStaffPasswordResetUseCase(staffPasswordResetRepository);
  const completePasswordReset = new CompleteStaffPasswordResetUseCase(
    staffPasswordResetRepository,
    staffPasswordSetter,
    staffSessionRevoker,
    auditLogRepository,
  );
  const requestPasswordReset = new RequestStaffPasswordResetUseCase(
    staffUserLookup,
    staffPasswordResetRepository,
    new BackofficePasswordResetLinkBuilder(staffDoorOrigins),
    auditLogRepository,
  );
  const changeOwnPassword = new ChangeOwnPasswordUseCase(
    freshAuthVerifier,
    staffPasswordSetter,
    staffSessionRevoker,
    auditLogRepository,
  );
  const startOwnMfaEnrollment = new StartOwnMfaEnrollmentUseCase(staffSecondFactor);
  const confirmOwnMfaEnrollment = new ConfirmOwnMfaEnrollmentUseCase(staffSecondFactor, auditLogRepository);
  const regenerateOwnRecoveryCodes = new RegenerateOwnRecoveryCodesUseCase(
    freshAuthVerifier,
    staffSecondFactor,
    auditLogRepository,
  );
  const disableOwnMfa = new DisableOwnMfaUseCase(freshAuthVerifier, staffSecondFactor, auditLogRepository);
  const staffTrustedBrowsers = new DrizzleStaffTrustedBrowsers(db);
  const forgetOwnTrustedBrowsers = new ForgetOwnTrustedBrowsersUseCase(staffTrustedBrowsers, auditLogRepository);

  const setFeatureFlag = new SetFeatureFlagOverrideUseCase(featureFlagOverrideRepository, auditLogRepository);
  const updateSettings = new UpdatePlatformSettingsUseCase(platformSettingsRepository);
  const backupRestoreRepository = new DrizzleBackupRestoreRepository(db);
  const backupCapabilities = createBackupRestoreCapabilities(config);
  const backups = {
    capabilities: backupCapabilities,
    overview: new GetBackupsOverviewUseCase(backupCapabilities, backupRestoreRepository),
    request: new RequestBackupRestoreUseCase(backupCapabilities, backupRestoreRepository, auditLogRepository),
    discard: new DiscardBackupRestoreUseCase(backupCapabilities, backupRestoreRepository, auditLogRepository),
    runNext: new RunNextBackupRestoreUseCase(
      backupCapabilities,
      backupRestoreRepository,
      auditLogRepository,
      repositoryMigrationStamps(),
    ),
  };

  const retireCatalogEntry = new RetireCatalogEntryUseCase(catalogEntryRepository, auditLogRepository);
  const deleteClassGroups = new DeleteClassGroupsUseCase(new DrizzleClassGroupDeletionRepository(db));
  const restoreCatalogEntry = new RestoreCatalogEntryUseCase(catalogEntryRepository, auditLogRepository);
  const getCatalogEntryState = new GetCatalogEntryStateUseCase(catalogEntryRepository);
  const createCourse = new CreateCourseUseCase(
    courseRepository,
    languageRepository,
    auditLogRepository,
    assessmentSchemeRepository,
  );
  const duplicateCourse = new DuplicateCourseUseCase(
    courseRepository,
    planRepository,
    languageRepository,
    auditLogRepository,
    assessmentSchemeRepository,
  );
  const updateCourse = new UpdateCourseUseCase(
    courseRepository,
    languageRepository,
    auditLogRepository,
    assessmentSchemeRepository,
  );
  const createLanguage = new CreateLanguageUseCase(languageRepository, auditLogRepository);
  const renameLanguage = new RenameLanguageUseCase(languageRepository, auditLogRepository);
  const retireLanguage = new RetireLanguageUseCase(languageRepository, auditLogRepository);
  const createPlan = new CreatePlanUseCase(courseRepository, planRepository, auditLogRepository);
  const renamePlan = new RenamePlanUseCase(planRepository, auditLogRepository);
  const schedulePlanPrice = new SchedulePlanPriceUseCase(planRepository, auditLogRepository);
  const createPeriod = new CreateAcademicPeriodUseCase(academicPeriodRepository, auditLogRepository);
  const updatePeriod = new UpdateAcademicPeriodUseCase(academicPeriodRepository, auditLogRepository);
  const duplicatePeriod = new DuplicateClassGroupsUseCase(academicPeriodRepository, classGroupRepository, auditLogRepository);
  const createClassGroup = new CreateClassGroupUseCase(
    courseRepository,
    academicPeriodRepository,
    classGroupRepository,
    teacherRepository,
    auditLogRepository,
    planRepository,
  );
  const updateClassGroup = new UpdateClassGroupUseCase(
    courseRepository,
    classGroupRepository,
    teacherRepository,
    auditLogRepository,
    planRepository,
  );
  const addClassGroupModule = new AddClassGroupModuleUseCase(
    courseRepository,
    classGroupRepository,
    teacherRepository,
    auditLogRepository,
  );
  const updateClassGroupModule = new UpdateClassGroupModuleUseCase(
    courseRepository,
    classGroupRepository,
    teacherRepository,
    auditLogRepository,
  );
  const retireClassGroupModule = new RetireClassGroupModuleUseCase(classGroupRepository, auditLogRepository);
  const advanceClassGroupStatus = new AdvanceClassGroupStatusUseCase(classGroupRepository, auditLogRepository);
  const joinWaitlist = new JoinWaitlistUseCase(classGroupRepository, waitlistRepository, auditLogRepository);
  const leaveWaitlist = new LeaveWaitlistUseCase(waitlistRepository, auditLogRepository);

  const portalLinkBuilder = new PortalLinkBuilder(config.PORTAL_PUBLIC_URL);
  const settlePayment = new SettlePaymentUseCase(
    paymentSettlementRepository,
    enrollmentEmailContextLookup,
    paymentEmailContextLookup,
    portalLinkBuilder,
  );

  const portalAccessRepository = new DrizzlePortalAccessRepository(db);
  const portal = {
    resolveSignInEmail: new ResolvePortalSignInEmailUseCase(portalAccessRepository),
    requestPasswordReset: new RequestPortalPasswordResetUseCase(portalAccessRepository, portalLinkBuilder, auditLogRepository),
    completeAccess: new CompletePortalAccessUseCase(
      portalAccessRepository,
      new BetterAuthPortalPasswordSetter(db),
      staffSessionRevoker,
      auditLogRepository,
    ),
    issueAccess: new IssuePortalAccessUseCase(portalAccessRepository, portalLinkBuilder, auditLogRepository),
  };

  const demoAccessRepository = new DrizzleDemoAccessRepository(db, credentialCipher);
  const demo = {
    repository: demoAccessRepository,
    create: new CreateDemoAccessUseCase(demoAccessRepository, portal.issueAccess, createInvite, auditLogRepository),
    revoke: new RevokeDemoAccessUseCase(demoAccessRepository, auditLogRepository),
  };

  const receiptValidationRepository = new DrizzleReceiptValidationRepository(db);
  const validateReceipt = new ValidateReceiptUseCase(
    receiptValidationRepository,
    platformSettingsRepository,
    enrollmentEmailContextLookup,
    paymentEmailContextLookup,
  );

  // Queries (read-only, no domain invariant to protect — see class docs)
  const listStudents = new ListStudentsQuery(db);
  const getStudent = new GetStudentQuery(db);
  const studentPortal = new StudentPortalQuery(db, getStudent);
  const studentEnrollmentHistory = new StudentEnrollmentHistoryQuery(db);
  const studentActivity = new StudentActivityQuery(db);
  const studentPayments = new StudentPaymentsQuery(db);
  const listEnrollments = new ListEnrollmentsQuery(db);
  const listPayments = new ListPaymentsQuery(db);
  const listPaymentReviewQueue = new ListPaymentReviewQueueQuery(db, platformSettingsRepository);
  const dashboardSummary = new DashboardSummaryQuery(db);
  const report = new ReportQuery(db);
  const paymentReceiptImage = new PaymentReceiptImageQuery(db, receiptObjectStore);
  const listOpenClassGroups = new ListOpenClassGroupsQuery(db);
  const listMoveTargets = new ListMoveTargetsQuery(db);
  const getPublicCatalog = new GetPublicCatalogQuery(db);
  const listCourses = new ListCoursesQuery(db);
  const listLanguages = new ListLanguagesQuery(db);
  const getCourse = new GetCourseQuery(db);
  const listPeriods = new ListPeriodsQuery(db);
  const listClassGroups = new ListClassGroupsQuery(db);
  const listTeachers = new ListTeachersQuery(db, platformSettingsRepository);
  const getTeacher = new GetTeacherQuery(db, listTeachers, listClassGroups);
  const listTeacherOptions = new ListTeacherOptionsQuery(db);
  const listInvitableTeachers = new ListInvitableTeachersQuery(db);
  const listWaitlist = new ListWaitlistQuery(db);
  const classGroupRoster = new ClassGroupRosterQuery(db);
  const teachingReader = new DrizzleTeachingReader(db, classGroupRoster);
  const gradeRepository = new DrizzleGradeRepository(db);
  const gradeRegisterRepository = new DrizzleGradeRegisterRepository(db);
  const listOwnClassGroups = new ListOwnClassGroupsUseCase(teacherRepository, teachingReader);
  const getOwnClassGroup = new GetOwnClassGroupUseCase(teacherRepository, teachingReader);
  const listStaff = new ListStaffQuery(db);
  const listStaffRoleChanges = new ListStaffRoleChangesQuery(db);
  const auditLogQuery = new AuditLogQuery(db);
  const emailFlowCounts = new EmailFlowCountsQuery(db);
  const emailDeliveryQuery = new EmailDeliveryQuery(db);
  const getPasswordChangedAt = new GetPasswordChangedAtQuery(db);

  return {
    production: config.NODE_ENV === "production",
    config,
    logger,
    auth,
    db,
    edge,
    identity: {
      currentSession,
      staffAccess,
      staffProfileRepository,
      freshAuthVerifier,
      userRoleRepository,
      userPreferenceRepository,
      auditLogRepository,
      staffAccessRepository,
      staffAccountProvisioner,
      staffUserLookup,
      staffPasswordSetter,
      staffSecondFactor,
      staffTrustedBrowsers,
      trustedBrowserGate: new TrustedBrowserGate(db, staffAccess),
    },
    notifications: {
      outbox: outboxRepository,
      wording: emailTemplateRepository,
      attachments: new SupervisionReportAttachmentResolver(
        new DrizzleSupervisionReportRepository(db),
        new SupervisionReportPdf(new WeasyPrintRenderer()),
      ),
      provider: notificationProvider,
      delivery: new DrizzleEmailDeliveryRepository(db),
      push: {
        repository: new DrizzlePushRepository(db),
        sender: pushSender?.sender ?? null,
        publicKey: pushSender?.publicKey ?? null,
        allows: (recipient) => pushRecipients.allows(recipient),
      },
    },
    storage: {
      objectStore: receiptObjectStore,
    },
    reportFacts: new ReportFactsRefresher(db),
    documents: {
      engine: templateEngine,
      compiler: documentCompiler,
      preview: documentPreview,
      teacherContract: new TeacherContractDocumentService(
        documentPreview,
        documentTemplateRepository,
        teacherRepository,
        teacherContractRepository,
        auditLogRepository,
      ),
      issued: new IssuedDocumentService(
        documentPreview,
        documentTemplateRepository,
        issuedDocumentRepository,
        platformSettingsRepository,
        auditLogRepository,
        config.PORTAL_PUBLIC_URL,
      ),
      gradeRegisterRecords: new GradeRegisterRecordService(
        documentPreview,
        documentTemplateRepository,
        new DrizzleGradeRegisterRecordRepository(db),
        teacherRepository,
        platformSettingsRepository,
        auditLogRepository,
      ),
      supervisionReports: new SupervisionReportPdf(new WeasyPrintRenderer()),
    },
    repositories: {
      issuedDocuments: issuedDocumentRepository,
      catalogEntry: catalogEntryRepository,
      course: courseRepository,
      academicPeriod: academicPeriodRepository,
      classGroup: classGroupRepository,
      waitlist: waitlistRepository,
      plan: planRepository,
      student: studentRepository,
      guardian: guardianRepository,
      teacher: teacherRepository,
      teaching: teachingReader,
      enrollment: enrollmentRepository,
      publicEnrollment: publicEnrollmentRepository,
      seatHold: seatHoldRepository,
      emailVerification: emailVerificationRepository,
      receiptUpload: receiptUploadRepository,
      procedure: procedureRepository,
      receiptExtraction: receiptExtractionRepository,
      receiptReread: receiptRereadRepository,
      planPriceLookup,
      portalAccess: portalAccessRepository,
      staffInvite: staffInviteRepository,
      staffPasswordReset: staffPasswordResetRepository,
      featureFlagOverride: featureFlagOverrideRepository,
      platformSettings: platformSettingsRepository,
      templates: documentTemplateRepository,
    },
    useCases: {
      survey: (() => {
        const surveys = new DrizzleStudentSurveyRepository(db);
        return {
          listPortal: new ListPortalSurveysUseCase(surveys),
          submit: new SubmitSurveyAnswerUseCase(surveys),
          sendInvitations: new SendSurveyInvitationsUseCase(surveys, `${config.PORTAL_PUBLIC_URL}/portal/surveys`),
          metrics: new GetSurveyMetricsUseCase(surveys),
          settings: new GetSurveyRulesUseCase(surveys),
          updateSettings: new UpdateSurveyRulesUseCase(surveys),
        };
      })(),
      complaint: complaintUseCases(new DrizzleComplaintRepository(db), new DrizzleComplaintInboxRepository(db), platformSettingsRepository),
      supervision: (() => {
        const supervisions = new DrizzleSupervisionRepository(db);
        return {
          form: new GetCurrentSupervisionFormUseCase(supervisions),
          runs: new ListSupervisableModuleRunsUseCase(supervisions),
          record: new RecordSupervisionUseCase(supervisions),
          list: new ListSupervisionsUseCase(supervisions),
          get: new GetSupervisionUseCase(supervisions),
          correct: new CorrectSupervisionUseCase(supervisions),
          agenda: new GetSupervisionAgendaUseCase(supervisions),
          blocks: new GetSupervisionBlocksUseCase(supervisions),
          updateBlocks: new UpdateSupervisionBlocksUseCase(supervisions),
          retire: new RetireSupervisionUseCase(supervisions),
          teachers: new ListSupervisionTeachersUseCase(supervisions),
          incidents: (() => {
            const incidents = new DrizzleSupervisionIncidentRepository(db);
            return {
              types: new ListIncidentTypesUseCase(incidents),
              createType: new CreateIncidentTypeUseCase(incidents),
              updateType: new UpdateIncidentTypeUseCase(incidents),
              retireType: new RetireIncidentTypeUseCase(incidents),
              record: new RecordIncidentUseCase(incidents),
              get: new GetIncidentUseCase(incidents),
              correct: new CorrectIncidentUseCase(incidents),
              retire: new RetireIncidentUseCase(incidents),
              list: new ListIncidentsUseCase(incidents),
            };
          })(),
          risk: (() => {
            const risk = new DrizzleSupervisionRiskRepository(db);
            return {
              month: new GetRiskMonthUseCase(risk),
              adjust: new AdjustRiskLevelUseCase(risk),
              adjustments: new ListRiskAdjustmentsUseCase(risk),
              incidents: new ListRiskIncidentsUseCase(risk),
              close: new CloseRiskMonthUseCase(risk),
              rules: new GetRiskRulesUseCase(risk),
              updateRules: new UpdateRiskRulesUseCase(risk),
            };
          })(),
          metrics: (() => {
            const metrics = new DrizzleSupervisionMetricsRepository(db);
            return {
              month: new GetMetricsMonthUseCase(metrics),
              supervisor: new ListSupervisorSupervisionsUseCase(metrics),
              mine: new GetMyMetricsUseCase(metrics),
              analysis: new GetMonthAnalysisUseCase(metrics),
              updateAnalysis: new UpdateMonthAnalysisUseCase(metrics),
              settings: new GetMetricsSettingsUseCase(metrics),
              updateSettings: new UpdateMetricsSettingsUseCase(metrics),
            };
          })(),
          reports: (() => {
            const reports = new DrizzleSupervisionReportRepository(db);
            const labels: ModuleLabels = {
              module: (n) => documentCopy.supervisionReport.module.replace("{n}", String(n)),
              fullCourse: documentCopy.supervisionReport.fullCourse,
            };
            return {
              list: new ListSupervisionReportsUseCase(reports),
              generate: new GenerateSupervisionReportsUseCase(reports, labels),
              regenerate: new RegenerateSupervisionReportUseCase(reports, labels),
              get: new GetSupervisionReportUseCase(reports),
              listOwn: new ListOwnSupervisionReportsUseCase(reports, teacherRepository),
              getOwn: new GetOwnSupervisionReportUseCase(reports, teacherRepository),
              send: new SendSupervisionReportsUseCase(reports),
              sendOne: new SendSupervisionReportUseCase(reports),
              sendProof: new SendSupervisionReportProofUseCase(reports),
              topics: new ListReportTopicsUseCase(reports),
              createTopic: new CreateReportTopicUseCase(reports),
              updateTopic: new UpdateReportTopicUseCase(reports),
              retireTopic: new RetireReportTopicUseCase(reports),
            };
          })(),
          assignments: (() => {
            const assignments = new DrizzleSupervisionAssignmentRepository(db);
            const canSupervise: CanSupervise = (subject) => staffAccess.has(subject, "supervision.record_own");
            return {
              supervisors: new ListSupervisorsUseCase(assignments, canSupervise),
              runs: new ListAssignableRunsUseCase(assignments, canSupervise, () => supervisions.blocks()),
              change: new ChangeSupervisionAssignmentsUseCase(assignments, canSupervise),
            };
          })(),
        };
      })(),
      teacher: {
        register: registerTeacher,
        completeOnboarding: completeTeacherOnboarding,
        update: updateTeacher,
        updateAvailability: updateTeacherAvailability,
        setRosterStatus: setTeacherRosterStatus,
        openContract: new OpenTeacherContractUseCase(
          teacherContractRepository,
          teacherContractStorage,
          auditLogRepository,
        ),
      },
      classroomAccount: {
        create: new CreateClassroomAccountUseCase(classroomAccountRepository, credentialCipher, auditLogRepository),
        update: new UpdateClassroomAccountUseCase(classroomAccountRepository, credentialCipher, auditLogRepository),
        retire: new RetireClassroomAccountUseCase(classroomAccountRepository, auditLogRepository),
        revealPassword: new RevealClassroomAccountPasswordUseCase(
          classroomAccountRepository,
          credentialCipher,
          auditLogRepository,
        ),
        getOwnAccess: new GetOwnClassroomAccessUseCase(
          teacherRepository,
          classroomAccountRepository,
          credentialCipher,
          auditLogRepository,
        ),
      },
      teaching: {
        listOwnClassGroups,
        getOwnClassGroup,
        listOwnClassGroupStudents: new ListOwnClassGroupStudentsUseCase(getOwnClassGroup, teachingReader),
        listOwnClassGroupGrades: new ListOwnClassGroupGradesUseCase(
          getOwnClassGroup,
          teachingReader,
          gradeRepository,
          assessmentSchemeRepository,
        ),
        recordOwnClassGroupGrades: new RecordOwnClassGroupGradesUseCase(
          getOwnClassGroup,
          teachingReader,
          gradeRepository,
          platformSettingsRepository,
          assessmentSchemeRepository,
        ),
        editOwnClassGroupGrade: new EditOwnClassGroupGradeUseCase(
          getOwnClassGroup,
          teachingReader,
          gradeRepository,
          platformSettingsRepository,
          assessmentSchemeRepository,
        ),
        getOwnGradeRegister: new GetOwnGradeRegisterUseCase(
          getOwnClassGroup,
          gradeRegisterRepository,
          platformSettingsRepository,
        ),
        submitOwnGradeRegister: new SubmitOwnGradeRegisterUseCase(getOwnClassGroup, gradeRegisterRepository),
        listOwnGradeRegisters: new ListOwnGradeRegistersUseCase(
          listOwnClassGroups,
          gradeRegisterRepository,
          platformSettingsRepository,
        ),
        listClassGroupGradeRegisters: new ListClassGroupGradeRegistersUseCase(
          teachingReader,
          gradeRegisterRepository,
          platformSettingsRepository,
        ),
        listGradeRegisters: new ListGradeRegistersUseCase(gradeRegisterRepository, platformSettingsRepository),
        returnGradeRegister: new ReturnGradeRegisterUseCase(teachingReader, gradeRegisterRepository),
        confirmGradeRegister: new ConfirmGradeRegisterUseCase(
          teachingReader,
          gradeRegisterRepository,
          platformSettingsRepository,
        ),
        summary: new GetTeachingSummaryUseCase(listOwnClassGroups, teachingReader),
        previewProgression: new PreviewProgressionUseCase(teachingReader, progressionRepository, platformSettingsRepository),
        applyProgression: new ApplyProgressionUseCase(teachingReader, progressionRepository, platformSettingsRepository),
        listClassGroupGrades: new ListClassGroupGradesUseCase(teachingReader, gradeRepository, assessmentSchemeRepository),
        recordClassGroupGrades: new RecordClassGroupGradesUseCase(
          teachingReader,
          gradeRepository,
          platformSettingsRepository,
          assessmentSchemeRepository,
        ),
        correctClassGroupGrade: new CorrectClassGroupGradeUseCase(
          teachingReader,
          gradeRepository,
          platformSettingsRepository,
          assessmentSchemeRepository,
        ),
        listAssessmentSchemes: new ListAssessmentSchemesUseCase(assessmentSchemeRepository),
      },
      student: {
        register: registerStudent,
        update: updateStudent,
        saveGuardian,
        acceptGuardianConsent,
        updateOwnPhone,
      },
      enrollment: {
        createManual: createManualEnrollment,
        move: moveEnrollment,
        transfer: new TransferEnrollmentUseCase(
          new DrizzleEnrollmentTransferRepository(db),
          portalAccessRepository,
          portalLinkBuilder,
        ),
        freeze: new FreezeEnrollmentUseCase(freezeRepository, true),
        listReturnRuns: new ListReturnRunsUseCase(freezeRepository),
        returnFromFreeze: new ReturnFromFreezeUseCase(freezeRepository),
        sendFreezeReengagement: new SendFreezeReengagementUseCase(new DrizzleFreezeReengagementRepository(db)),
        sendCourseEndingRenewal: new SendCourseEndingRenewalUseCase(new DrizzleCourseEndingRenewalRepository(db)),
        submitPublic: submitPublicEnrollment,
        claimSeatHold,
        releaseSeatHold,
        expireSeatHolds,
        requestReceiptUpload,
        confirmReceiptUpload,
        requestManualReceiptUpload,
        confirmManualReceiptUpload,
        sendEmailVerification,
        confirmEmailVerification,
        screenReceiptUpload,
        validateReceipt,
      },
      procedure: procedureUseCases,
      monthly: monthlyUseCases,
      attachment: attachmentUseCases,
      payment: {
        settlePayment,
        requestReceiptReread: new RequestReceiptRereadUseCase(receiptRereadRepository),
      },
      document: {
        saveDraft: new SaveDocumentTemplateDraftUseCase(documentTemplateRepository, documentCompiler),
        publish: new PublishDocumentTemplateUseCase(documentTemplateRepository, documentCompiler, auditLogRepository),
      },
      staff: {
        promoteRole,
        createProfile,
        updateProfile,
        retireProfile,
        createInvite,
        renewInvite,
        cancelInvite,
        completeInvite,
        removeAccess,
        restoreAccess,
        retireAccount,
        createPasswordReset,
        renewPasswordReset,
        cancelPasswordReset,
        completePasswordReset,
        requestPasswordReset,
        changeOwnPassword,
        startOwnMfaEnrollment,
        confirmOwnMfaEnrollment,
        regenerateOwnRecoveryCodes,
        disableOwnMfa,
        forgetOwnTrustedBrowsers,
      },
      portal,
      emails: {
        resendDelivery: new ResendFailedEmailUseCase(new DrizzleEmailResendRepository(db)),
        sendProof: new SendEmailProofUseCase(new DrizzleEmailProofRepository(db)),
        getTemplate: new GetEmailTemplateUseCase(emailTemplateRepository, emailTemplateChecker),
        saveTemplateDraft: new SaveEmailTemplateDraftUseCase(emailTemplateRepository, emailTemplateChecker),
        publishTemplate: new PublishEmailTemplateUseCase(emailTemplateRepository, emailTemplateChecker, auditLogRepository),
        templateDraftCopy: new GetEmailTemplateDraftCopyUseCase(emailTemplateRepository, emailTemplateChecker),
      },
      platform: {
        setFeatureFlag,
        backups,
        demo,
        updateSettings,
      },
      catalog: {
        retire: retireCatalogEntry,
        deleteClassGroups,
        restore: restoreCatalogEntry,
        getState: getCatalogEntryState,
        createCourse,
        duplicateCourse,
        createLanguage,
        renameLanguage,
        retireLanguage,
        updateCourse,
        createPlan,
        renamePlan,
        schedulePlanPrice,
        createPeriod,
        updatePeriod,
        duplicatePeriod,
        createClassGroup,
        updateClassGroup,
        addClassGroupModule,
        updateClassGroupModule,
        retireClassGroupModule,
        advanceClassGroupStatus,
        joinWaitlist,
        leaveWaitlist,
      },
    },
    queries: {
      listStudents,
      getStudent,
      studentPortal,
      studentEnrollmentHistory,
      studentActivity,
      studentPayments,
      listTeachers,
      getTeacher,
      listTeacherOptions,
      listClassroomAccounts: new ListClassroomAccountsQuery(db, platformSettingsRepository),
      listInvitableTeachers,
      listEnrollments,
      listPayments,
      listPaymentReviewQueue,
      dashboardSummary,
      report,
      paymentReceiptImage,
      listOpenClassGroups,
      listMoveTargets,
      getPublicCatalog,
      listCourses,
      listLanguages,
      getCourse,
      listPeriods,
      listClassGroups,
      countAlmostFullClassGroups: new CountAlmostFullClassGroupsQuery(db),
      listWaitlist,
      classGroupRoster,
      classGroupMonthly: new ClassGroupMonthlyQuery(db),
      listStaff,
      listStaffRoleChanges,
      auditLog: auditLogQuery,
      emailFlowCounts,
      emailTemplates: emailTemplateRepository,
      emailDeliveries: emailDeliveryQuery,
      getPasswordChangedAt,
    },
  };
}

export const container = buildContainer();

/** The complaints book: the public form (OOC-63) and the team's inbox (OOC-58). */
function complaintUseCases(
  sheets: DrizzleComplaintRepository,
  inbox: DrizzleComplaintInboxRepository,
  settings: IPlatformSettingsRepository,
): AppUseCases["complaint"] {
  const list = new ListComplaintsUseCase(inbox, settings);
  return {
    file: new FileComplaintUseCase(sheets),
    list,
    summary: new ComplaintInboxSummaryUseCase(list),
    get: new GetComplaintUseCase(inbox, settings),
    listForStudent: new ListStudentComplaintsUseCase(inbox, settings),
    take: new TakeComplaintUseCase(inbox),
    answer: new AnswerComplaintUseCase(inbox),
  };
}
