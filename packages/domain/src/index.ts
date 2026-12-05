export { BaseModel, BaseModelPropsSchema } from "./shared/base/BaseModel.js";
export type { BaseModelProps } from "./shared/base/BaseModel.js";
export {
  BASE_PROPS_KEYS,
  SoftDeletableModel,
  SoftDeletableModelPropsSchema,
} from "./shared/base/SoftDeletableModel.js";
export type { SoftDeletableModelProps } from "./shared/base/SoftDeletableModel.js";
export { BaseUseCase } from "./shared/base/BaseUseCase.js";
export type {
  IBaseRepository,
  ISoftDeletableRepository,
} from "./shared/base/IBaseRepository.js";

export { HttpError } from "./shared/base/errors/HttpError.js";
export type { HttpErrorParams } from "./shared/base/errors/HttpError.js";
export { UnauthorizedError } from "./shared/base/errors/UnauthorizedError.js";
export { ForbiddenError } from "./shared/base/errors/ForbiddenError.js";
export { NotFoundError } from "./shared/base/errors/NotFoundError.js";
export { ConflictError } from "./shared/base/errors/ConflictError.js";
export { UnableToProcessEntryError } from "./shared/base/errors/UnableToProcessEntryError.js";
export { InvalidFieldsError } from "./shared/base/errors/InvalidFieldsError.js";

export * from "./student/fields.js";
export { Student, StudentPropsSchema, StudentFieldsSchema, CreateStudentSchema } from "./student/Student.js";
export type { StudentProps, CreateStudentDTO } from "./student/Student.js";
export type { IStudentRepository } from "./student/StudentRepository.js";
export {
  Teacher,
  TeacherPropsSchema,
  TeacherFieldsSchema,
  CreateTeacherSchema,
  TeacherStatusSchema,
  PendingTeacherDataSchema,
  TeacherOnboardingSchema,
  TEACHER_PROFILE_FIELDS,
} from "./teacher/Teacher.js";
export type {
  TeacherProps,
  CreateTeacherDTO,
  TeacherDataDTO,
  TeacherStatus,
  PendingTeacherDataDTO,
  TeacherOnboardingDTO,
  TeacherDataField,
} from "./teacher/Teacher.js";
export { TeacherDataSchema, TeacherAvailabilitySchema } from "./teacher/Teacher.js";
export type { ITeacherRepository, ClassroomSeatRule, ClassroomAccountWrite } from "./teacher/TeacherRepository.js";
export {
  ClassroomAccount,
  ClassroomAccountPropsSchema,
  ClassroomAccountFieldsSchema,
  ClassroomAccountChangesSchema,
  ClassroomPasswordField,
} from "./teacher/classroom/ClassroomAccount.js";
export type {
  ClassroomAccountProps,
  ClassroomAccountFieldsDTO,
  ClassroomAccountChangesDTO,
  ClassroomAccountField,
} from "./teacher/classroom/ClassroomAccount.js";
export type { IClassroomAccountRepository, ICredentialCipher } from "./teacher/classroom/ports.js";
export {
  CreateClassroomAccountUseCase,
  UpdateClassroomAccountUseCase,
  RetireClassroomAccountUseCase,
  RevealClassroomAccountPasswordUseCase,
  GetOwnClassroomAccessUseCase,
  type ClassroomCredentials,
} from "./teacher/classroom/ClassroomAccountUseCases.js";
export {
  TeacherAlreadyRegisteredError,
  TeacherNotFoundError,
  TeacherContractNotFoundError,
  TeacherOnboardingClosedError,
  TeacherProfileIncompleteError,
  ClassroomAccountNotFoundError,
  ClassroomAccountExistsError,
  ClassroomAccountFullError,
  ClassroomAccountInUseError,
  ClassroomAccountTeacherInactiveError,
  ClassroomCredentialsUnavailableError,
} from "./teacher/errors.js";
export {
  CompleteTeacherOnboardingUseCase,
  type CompleteTeacherOnboardingInput,
} from "./teacher/CompleteTeacherOnboardingUseCase.js";
export { TeacherContract, TeacherContractPropsSchema, TeacherContractPeriodSchema } from "./teacher/TeacherContract.js";
export type { TeacherContractProps, TeacherContractFile, TeacherContractPeriodDTO } from "./teacher/TeacherContract.js";
export type { ITeacherContractRepository } from "./teacher/TeacherContractRepository.js";
export type { ITeacherContractStorage } from "./teacher/TeacherContractStorage.js";
export { OpenTeacherContractUseCase, TEACHER_CONTRACT_URL_TTL_SECONDS } from "./teacher/TeacherContractUseCases.js";
export { RegisterTeacherUseCase, type RegisterTeacherInput } from "./teacher/RegisterTeacherUseCase.js";
export { UpdateTeacherUseCase, type UpdateTeacherInput } from "./teacher/UpdateTeacherUseCase.js";
export {
  UpdateTeacherAvailabilityUseCase,
  type UpdateTeacherAvailabilityInput,
} from "./teacher/UpdateTeacherAvailabilityUseCase.js";
export {
  SetTeacherRosterStatusUseCase,
  TEACHER_LEFT_ROSTER_BAN_REASON,
  type SetTeacherRosterStatusInput,
  type SetTeacherRosterStatusOutput,
} from "./teacher/SetTeacherRosterStatusUseCase.js";
export type { GradingClassGroup, ITeachingReader, TeachingClassGroup, TeachingStudent } from "./teaching/TeachingReader.js";
export { isOwnClassGroup, isTeaching, ownTeacherId } from "./teaching/teachingScope.js";
export { ListOwnClassGroupsUseCase, type ListOwnClassGroupsInput } from "./teaching/ListOwnClassGroupsUseCase.js";
export { GetOwnClassGroupUseCase, type GetOwnClassGroupInput } from "./teaching/GetOwnClassGroupUseCase.js";
export { ListOwnClassGroupStudentsUseCase } from "./teaching/ListOwnClassGroupStudentsUseCase.js";
export { GetTeachingSummaryUseCase, type TeachingSummary } from "./teaching/GetTeachingSummaryUseCase.js";
export {
  MAX_GRADE,
  MIN_GRADE,
  isValidScore,
  sameGrade,
  isOfficialGrade,
  MAX_CORRECTION_REASON_LENGTH,
  type CorrectGradeOutcome,
  type EditGradeOutcome,
  type GradeEntry,
  type GradeHistoryEntry,
  type GradeValue,
  type GradeWithHistory,
  type IGradeRepository,
  type RecordedGrade,
  type RecordGradesResult,
} from "./teaching/Grade.js";
export { GRADING_OPEN, postGrades, type GradeEntryInput, type GradingScope } from "./teaching/gradePosting.js";
export {
  ASSESSMENT_SECTIONS,
  assessmentOfGrade,
  checkExamScores,
  computeExamGrade,
  examMaxPoints,
  examPoints,
  isValidExamScore,
  resolveGradeInput,
  sameExamScores,
  schemesOfGrades,
  type AssessmentExam,
  type AssessmentScheme,
  type AssessmentSection,
  type ExamGradeReason,
  type ExamGradeResult,
  type ExamScore,
  type ExamScores,
  type GradeAssessment,
  type GradeExams,
  type GradeInput,
  type IAssessmentSchemeRepository,
  type ResolvedGrade,
  type ScoreBand,
} from "./teaching/assessment.js";
export { ListAssessmentSchemesUseCase } from "./teaching/ListAssessmentSchemesUseCase.js";
export {
  ApplyProgressionUseCase,
  PreviewProgressionUseCase,
  verdictOf,
  type ApplyProgressionInput,
  type IProgressionRepository,
  type ProgressionPreview,
  type ProgressionPreviewSeat,
  type ProgressionRun,
  type ProgressionSeat,
  type ProgressionVerdict,
} from "./teaching/progression.js";
export {
  ListClassGroupGradesUseCase,
  RecordClassGroupGradesUseCase,
  CorrectClassGroupGradeUseCase,
  type ClassGroupGradeSheet,
  type RecordClassGroupGradesInput,
  type CorrectClassGroupGradeInput,
} from "./teaching/ClassGroupGradesUseCases.js";
export {
  ListOwnClassGroupGradesUseCase,
  RecordOwnClassGroupGradesUseCase,
  EditOwnClassGroupGradeUseCase,
  GetOwnGradeRegisterUseCase,
  SubmitOwnGradeRegisterUseCase,
  ListOwnGradeRegistersUseCase,
  type RecordOwnClassGroupGradesInput,
  type EditOwnClassGroupGradeInput,
} from "./teaching/OwnClassGroupGradesUseCases.js";
export {
  GRADE_REGISTER_STATUSES,
  MAX_REGISTER_RETURN_NOTE_LENGTH,
  lateness,
  registerDeadline,
  teacherMayEdit,
  type ConfirmedSeat,
  type GradeRegisterListFilters,
  type GradeRegisterListRow,
  type GradeRegisterStatus,
  type GradeRegisterStep,
  type GradeRegisterStepKind,
  type GradeRegisterView,
  type IGradeRegisterRepository,
  type RegisterTransitionOutcome,
} from "./teaching/gradeRegister.js";
export {
  ConfirmGradeRegisterUseCase,
  ListClassGroupGradeRegistersUseCase,
  ListGradeRegistersUseCase,
  ReturnGradeRegisterUseCase,
  type RegisterStepInput,
} from "./teaching/GradeRegisterUseCases.js";
export {
  gradeEmails,
  correctedGradeEmails,
  updatedGradeEmails,
  officialGradeEmails,
  type GradeEmailFacts,
} from "./notification/gradeEmails.js";
export { issuedDocumentEmails, type IssuedDocumentEmailFacts } from "./notification/issuedDocumentEmails.js";
export {
  ISSUED_DOCUMENT_KINDS,
  ISSUED_DOCUMENT_STATUSES,
  REVOCATION_REASON_MAX_LENGTH,
  VERIFICATION_CODE_ALPHABET,
  issuedDocumentStatus,
  newDocumentCode,
  normalizeDocumentCode,
  type IssuedDocument,
  type IssuedDocumentKind,
  type IssuedDocumentStatus,
} from "./issuedDocument/IssuedDocument.js";
export {
  CERTIFICATE_BLOCK_REASONS,
  certificateBlockReason,
  closesTheCourse,
  type CertificateBlockReason,
  type CertificateCandidate,
  type CertificateGrade,
  type CertificateRuleContext,
} from "./issuedDocument/certificateEligibility.js";
export {
  CertificateNothingToIssueError,
  CertificateRunNotLastModuleError,
  IssuedDocumentAlreadyRevokedError,
  IssuedDocumentNotFoundError,
  IssuedDocumentRevocationReasonRequiredError,
} from "./issuedDocument/errors.js";
export {
  Guardian,
  GuardianPropsSchema,
  GuardianFieldsSchema,
  CreateGuardianSchema,
  GuardianRelationshipSchema,
} from "./student/Guardian.js";
export type { GuardianProps, CreateGuardianDTO, GuardianRelationship } from "./student/Guardian.js";
export type { IGuardianRepository } from "./student/GuardianRepository.js";
export { GuardianRequiredForMinorError, StudentAlreadyRegisteredError, StudentNotFoundError } from "./student/errors.js";
export { UpdateStudentUseCase, type UpdateStudentInput } from "./student/UpdateStudentUseCase.js";
export { SaveGuardianUseCase, type SaveGuardianInput } from "./student/SaveGuardianUseCase.js";
export {
  CURRENT_CONSENT_VERSION,
  guardianConsentStateOf,
  isGuardianAccount,
  type GuardianConsentState,
} from "./student/guardianConsent.js";
export type {
  GuardianConsentSubject,
  IGuardianConsentRepository,
  NewGuardianConsent,
} from "./student/GuardianConsentRepository.js";
export {
  AcceptGuardianConsentUseCase,
  type AcceptGuardianConsentInput,
  type AcceptGuardianConsentOutcome,
} from "./student/AcceptGuardianConsentUseCase.js";
export type { IPortalProfileFileRepository } from "./student/PortalProfileFileRepository.js";
export { UpdateOwnPhoneUseCase, type UpdateOwnPhoneInput } from "./student/UpdateOwnPhoneUseCase.js";
export {
  RegisterStudentUseCase,
  type RegisterStudentInput,
  type RegisterStudentOutput,
} from "./student/RegisterStudentUseCase.js";

export { Enrollment, EnrollmentPropsSchema, SeatStatusSchema } from "./enrollment/Enrollment.js";
export type { EnrollmentProps, SeatStatus } from "./enrollment/Enrollment.js";
export { Payment, PaymentPropsSchema, PaymentMethodSchema, PaymentRailSchema, PaymentStatusSchema } from "./enrollment/Payment.js";
export type { PaymentProps, PaymentMethod, PaymentStatus } from "./enrollment/Payment.js";
export type { IEnrollmentRepository } from "./enrollment/EnrollmentRepository.js";
export type { IPlanPriceLookup } from "./enrollment/PlanPriceLookup.js";
export type {
  IEnrollmentEmailContextLookup,
  EnrollmentEmailContext,
  IPaymentEmailContextLookup,
} from "./enrollment/EnrollmentEmailContextLookup.js";

export {
  LocaleSchema,
  DEFAULT_LOCALE,
  EMAIL_TEMPLATE_KEYS,
} from "./notification/EmailNotification.js";
export type {
  Locale,
  EmailTemplateKey,
  EmailTemplateVars,
  LotEmailItem,
  EmailScheduleSlot,
  EmailNotification,
} from "./notification/EmailNotification.js";
export {
  EMAIL_CATALOG,
  EMAIL_CATALOG_KEYS,
  EMAIL_STAGES,
  EMAIL_AUDIENCES,
  EDITABLE_EMAIL_KEYS,
  isEditableEmailKey,
  type EditableEmailKey,
  type EmailCatalogKey,
  type EmailStage,
  type EmailAudience,
  type EmittedEmailKey,
} from "./notification/emailCatalog.js";
export {
  PUSH_EMAIL_KEYS,
  PUSH_MAX_AGE_HOURS,
  MAX_PUSH_SUBSCRIPTIONS_PER_ACCOUNT,
  isPushEmailKey,
  isAllowedPushEndpoint,
  type PushEmailKey,
} from "./notification/push.js";
export {
  STUDENT_DELIVERY_SUBJECTS,
  STUDENT_DELIVERY_TEMPLATES,
  DELIVERY_FAILURE_REASONS,
  isStudentDeliveryTemplate,
  isResendableTemplate,
  deliveryFailureReason,
  parseDeliveryDedupeKey,
  resendDedupeKey,
  type DeliverySubject,
  type StudentDeliveryTemplate,
  type DeliveryFailureReason,
  type DeliveryRecipientKind,
} from "./notification/emailDelivery.js";
export {
  ResendFailedEmailUseCase,
  type FailedDelivery,
  type IEmailDeliveryRepository,
  type ResendFailedEmailInput,
} from "./notification/ResendFailedEmailUseCase.js";
export {
  EmailTemplateDraftMissingError,
  EmailTemplateHasIssuesError,
  EmailTemplateNotEditableError,
  EmailTemplatePublishConflictError,
  GetEmailTemplateDraftCopyUseCase,
  GetEmailTemplateUseCase,
  PublishEmailTemplateUseCase,
  SaveEmailTemplateDraftUseCase,
  type EmailCopy,
  type EmailTemplateCheck,
  type EmailTemplateContent,
  type EmailTemplateDraft,
  type EmailTemplateIssue,
  type EmailTemplateState,
  type EmailTemplateVersion,
  type IEmailTemplateChecker,
  type IEmailTemplateRepository,
} from "./notification/emailTemplate.js";
export {
  MAX_EMAIL_PROOF_RECIPIENTS,
  SendEmailProofUseCase,
  type EmailProofMessage,
  type IEmailProofRepository,
  type SendEmailProofInput,
} from "./notification/SendEmailProofUseCase.js";
export {
  EMAIL_DELIVERY_KINDS,
  EMAIL_DELIVERY_REASONS,
  deliveryStatusOf,
  deliveryStatusRank,
  type EmailDeliveryKind,
  type EmailDeliveryReason,
  type EmailDeliveryStatus,
  type EmailDeliveryEvent,
} from "./notification/emailDelivery.js";
export {
  enrollmentRecipients,
  enrollmentReceivedEmails,
  paymentUnderReviewEmails,
  paymentApprovedEmails,
  paymentRejectedEmails,
  lotRecipients,
  receivedEmailsFor,
  underReviewEmailsFor,
  approvedEmailsFor,
  rejectedEmailsFor,
  type PaymentEmailFacts,
  type PaymentItemEmailFacts,
  type PaymentCoverageEmailFacts,
  type LotRecipient,
  type EnrollmentEmailFacts,
  type EnrollmentRecipient,
  type EnrollmentRecipientKind,
} from "./notification/enrollmentEmails.js";
export type {
  IPublicEnrollmentRepository,
  PublicEnrollmentContext,
  PublicEnrollmentPersonToWrite,
  PublicEnrollmentItemToWrite,
  SubmitPublicEnrollmentParams,
  SubmitPublicEnrollmentResult,
} from "./enrollment/PublicEnrollmentRepository.js";
export {
  ClassGroupFullError,
  ClassGroupNotFoundError,
  OperationNumberAlreadyUsedError,
  PaymentAlreadySettledError,
  PaymentNotFoundError,
  PaymentSeatReleasedError,
  ReceiptNotRereadableError,
  ReceiptRereadInProgressError,
  PlanPriceNotFoundError,
  PlanNotSoldByClassGroupError,
  ReceiptNotReadyError,
  ReceiptNotUploadedError,
  ReceiptUploadNotFoundError,
  SeatHoldExpiredError,
  StudentBelowMinimumAgeError,
  LotDuplicatePersonError,
  LotDuplicateCourseError,
  EmailVerificationAttemptsExhaustedError,
  EmailVerificationCodeExpiredError,
  EmailVerificationCodeInvalidError,
  EmailVerificationCooldownError,
  EmailVerificationNotFoundError,
  EmailVerificationTooManySendsError,
  EnrollmentMoveConflictError,
  EnrollmentMoveRefusedError,
  EnrollmentNotFoundError,
  type EnrollmentMoveRefusal,
} from "./enrollment/errors.js";
export {
  MoveEnrollmentUseCase,
  MOVE_REASON_MAX_LENGTH,
  type EnrollmentMoveSource,
  type EnrollmentMoveTarget,
  type IEnrollmentMoveRepository,
  type MoveEnrollmentInput,
  type MoveEnrollmentOutput,
} from "./enrollment/MoveEnrollmentUseCase.js";
export {
  ENROLLMENT_ORIGINS,
  EnrollmentOriginSchema,
  EnrollmentOriginInputSchema,
  type EnrollmentOrigin,
} from "./enrollment/EnrollmentOrigin.js";
export type { SeatHold } from "./enrollment/SeatHold.js";
export type { ISeatHoldRepository, ClaimSeatHoldResult } from "./enrollment/SeatHoldRepository.js";
export { ClaimSeatHoldUseCase, type ClaimSeatHoldInput } from "./enrollment/ClaimSeatHoldUseCase.js";
export { ReleaseSeatHoldUseCase } from "./enrollment/ReleaseSeatHoldUseCase.js";
export { ExpireSeatHoldsUseCase, EXPIRE_SEAT_HOLDS_BATCH } from "./enrollment/ExpireSeatHoldsUseCase.js";
export type { ReceiptUpload, ReceiptUploadStatus } from "./enrollment/ReceiptUpload.js";
export type { IReceiptUploadRepository, ReceiptUploadOwner } from "./enrollment/ReceiptUploadRepository.js";
export type { IReceiptStorage, PresignedReceiptUpload, StoredObjectHead } from "./enrollment/ReceiptStorage.js";
export {
  exifSignals,
  isReceiptFraudSignalKind,
  normalizeOperationNumber,
  payerNameMatches,
  RECEIPT_FRAUD_SIGNAL_KINDS,
  routesToHumanReview,
  type OperationNumberClaim,
  type ReceiptExifFacts,
  type ReceiptFraudSignal,
  type ReceiptFraudSignalKind,
} from "./enrollment/ReceiptScreening.js";
export type {
  IReceiptScreeningRepository,
  ReceiptLookalike,
  ReceiptScreeningSubject,
} from "./enrollment/ReceiptScreeningRepository.js";
export {
  ScreenReceiptUploadUseCase,
  MAX_LOOKALIKE_SIGNALS,
  type ScreenReceiptUploadInput,
  type ScreenReceiptUploadOutput,
} from "./enrollment/ScreenReceiptUploadUseCase.js";
export {
  RECEIPT_EXTRACTION_TIER_PRIMARY,
  RECEIPT_EXTRACTION_TIER_SECONDARY,
  ReceiptExtractionError,
  findExtractedField,
  type IReceiptExtractor,
  type ReceiptExtractedField,
  type ReceiptExtractedFieldName,
  type ReceiptExtraction,
  type ReceiptExtractionFailureReason,
  type ReceiptExtractionTier,
  type ReceiptImage,
} from "./enrollment/ReceiptExtraction.js";
export {
  RECEIPT_VERDICTS,
  RECEIPT_VERDICT_REASONS,
  classifyReceiptAmount,
  decideReceiptVerdict,
  isReceiptVerdict,
  isReceiptVerdictReason,
  type ReceiptValidationSettings,
  type ReceiptVerdict,
  type ReceiptVerdictOutcome,
  type ReceiptVerdictReason,
} from "./enrollment/ReceiptValidation.js";
export type {
  IReceiptValidationRepository,
  ReceiptValidationDetail,
  ReceiptValidationEffect,
  ReceiptValidationSubject,
} from "./enrollment/ReceiptValidationRepository.js";
export {
  ValidateReceiptUseCase,
  type ValidateReceiptInput,
  type ValidateReceiptOutput,
} from "./enrollment/ValidateReceiptUseCase.js";
export type {
  IReceiptExtractionRepository,
  IReceiptImageReader,
  ReceiptExtractionSubject,
} from "./enrollment/ReceiptExtractionRepository.js";
export {
  ExtractReceiptUseCase,
  type ExtractReceiptInput,
  type ExtractReceiptOutput,
  type RecordReceiptExtractionFailureInput,
} from "./enrollment/ExtractReceiptUseCase.js";
export {
  RequestReceiptUploadUseCase,
  RECEIPT_CONTENT_TYPES,
  type ReceiptContentType,
  type RequestReceiptUploadInput,
  type RequestReceiptUploadOutput,
} from "./enrollment/RequestReceiptUploadUseCase.js";
export {
  ConfirmReceiptUploadUseCase,
  type ConfirmReceiptUploadInput,
  type ConfirmReceiptUploadOutput,
} from "./enrollment/ConfirmReceiptUploadUseCase.js";
export {
  CreateManualEnrollmentUseCase,
  type CreateManualEnrollmentInput,
  type CreateManualEnrollmentOutput,
} from "./enrollment/CreateManualEnrollmentUseCase.js";
export {
  SubmitPublicEnrollmentUseCase,
  MAX_PUBLIC_LOT_ITEMS,
  type SubmitPublicEnrollmentPerson,
  type SubmitPublicEnrollmentItem,
  type SubmitPublicEnrollmentInput,
  type SubmitPublicEnrollmentOutput,
} from "./enrollment/SubmitPublicEnrollmentUseCase.js";

export type { Role } from "./identity/Role.js";
export { MASTER_EMAIL_DOMAINS, MFA_REQUIRED_ROLES, canHoldMaster, isOwnerEmail, requiresMfa } from "./identity/Role.js";
export type { AuthenticatedUser } from "./identity/AuthenticatedUser.js";
export {
  BOARD_ROLES,
  EVERYONE_PERMISSIONS,
  LOCKED_ROLES,
  MFA_SENSITIVE_PERMISSIONS,
  PERMISSION_ACCESS,
  PERMISSION_AREAS,
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
  accessOf,
  defaultPermissionsOf,
  grantOf,
  holdsMfaSensitive,
  isGrantable,
  isPermissionKey,
} from "./identity/permissionCatalog.js";
export type {
  BoardRole,
  PermissionAccess,
  PermissionArea,
  PermissionGrant,
  PermissionKey,
  StaffProfileView,
} from "./identity/permissionCatalog.js";
export {
  assertWithinActor,
  grantablePermissions,
  isBoardRole,
  isLockedRole,
  normalizeProfileName,
  profilePermissions,
  profileRequiresMfa,
} from "./identity/staffProfile/StaffProfile.js";
export type { StaffAssignment, StaffProfileRecord } from "./identity/staffProfile/StaffProfile.js";
export { cargoPermissions, comparablePermissions } from "./identity/staffProfile/cargoPermissions.js";
export type { IStaffProfileRepository, StaffProfileListing } from "./identity/staffProfile/IStaffProfileRepository.js";
export {
  CreateStaffProfileUseCase,
  RetireStaffProfileUseCase,
  UpdateStaffProfileUseCase,
} from "./identity/staffProfile/StaffProfileUseCases.js";
export type {
  CreateStaffProfileInput,
  RetireStaffProfileInput,
  StaffProfileActor,
  UpdateStaffProfileInput,
  UpdateStaffProfileOutput,
} from "./identity/staffProfile/StaffProfileUseCases.js";
export {
  StaffProfileBeyondOwnPermissionsError,
  StaffProfileInUseError,
  StaffProfileLockedError,
  StaffProfileNameInvalidError,
  StaffProfileNameTakenError,
  StaffProfileNotFoundError,
  StaffProfileOwnError,
  StaffProfilePermissionNotGrantableError,
} from "./identity/staffProfile/errors.js";
export {
  NotFreshlyAuthenticatedError,
  InsufficientPrivilegeError,
  CannotActOnSelfError,
  CurrentPasswordIncorrectError,
  NewPasswordRejectedError,
  MfaEnrollmentRequiredError,
  MfaRequiredForRoleError,
  MfaAlreadyEnabledError,
  MfaNotEnabledError,
  MfaCodeRejectedError,
  TeacherInviteRefusedError,
  TeacherRoleLockedError,
  TeacherOffRosterAccessError,
} from "./identity/errors.js";
export { STAFF_PASSWORD_MIN_LENGTH, meetsStaffPasswordPolicy } from "./identity/StaffPasswordPolicy.js";
export {
  STUDENT_PASSWORD_MAX_LENGTH,
  STUDENT_PASSWORD_MIN_LENGTH,
  meetsStudentPasswordPolicy,
  studentPasswordIssues,
} from "./identity/StudentPasswordPolicy.js";
export type { StudentPasswordIssue } from "./identity/StudentPasswordPolicy.js";
export type { ICurrentSessionPort } from "./identity/ports/ICurrentSessionPort.js";
export type { IUserRoleRepository, UserRoleAssignment } from "./identity/ports/IUserRoleRepository.js";
export type { IUserPreferenceRepository } from "./identity/ports/IUserPreferenceRepository.js";
export type { IAuditLogRepository, AuditLogEntry } from "./identity/ports/IAuditLogRepository.js";
export type { IFreshAuthVerifier } from "./identity/ports/IFreshAuthVerifier.js";
export type {
  IStaffInviteRepository,
  StaffInvite,
  CreateStaffInviteRecord,
} from "./identity/ports/IStaffInviteRepository.js";
export type {
  IStaffAccountProvisioner,
  ProvisionStaffAccountInput,
  ProvisionStaffAccountOutput,
} from "./identity/ports/IStaffAccountProvisioner.js";
export type { IStaffAccessRepository, RetirableStaffAccount } from "./identity/ports/IStaffAccessRepository.js";
export type { IStaffInviteLinkBuilder } from "./identity/ports/IStaffInviteLinkBuilder.js";
export type { IStaffUserLookup, StaffUserDisplay, ResettableStaffUser } from "./identity/ports/IStaffUserLookup.js";
export type {
  IStaffPasswordResetRepository,
  StaffPasswordReset,
  CreateStaffPasswordResetRecord,
  IssueSelfServiceResetRecord,
} from "./identity/ports/IStaffPasswordResetRepository.js";
export type { IStaffPasswordResetLinkBuilder } from "./identity/ports/IStaffPasswordResetLinkBuilder.js";
export type { IStaffPasswordSetter } from "./identity/ports/IStaffPasswordSetter.js";
export type { IStaffSessionRevoker } from "./identity/ports/IStaffSessionRevoker.js";
export type { IStaffTrustedBrowsers } from "./identity/ports/IStaffTrustedBrowsers.js";
export type {
  IStaffSecondFactor,
  StaffMfaState,
  MfaCodeFailure,
  ConfirmMfaEnrollmentResult,
} from "./identity/ports/IStaffSecondFactor.js";
export {
  PromoteUserRoleUseCase,
  type PromoteUserRoleInput,
  type PromoteUserRoleOutput,
} from "./identity/PromoteUserRoleUseCase.js";
export {
  CreateStaffInviteUseCase,
  type CreateStaffInviteInput,
  type CreateStaffInviteOutput,
} from "./identity/CreateStaffInviteUseCase.js";
export {
  RenewStaffInviteUseCase,
  type RenewStaffInviteInput,
  type RenewStaffInviteOutput,
} from "./identity/RenewStaffInviteUseCase.js";
export {
  CancelStaffInviteUseCase,
  type CancelStaffInviteInput,
} from "./identity/CancelStaffInviteUseCase.js";
export {
  CompleteStaffInviteUseCase,
  type CompleteStaffInviteInput,
  type CompleteStaffInviteOutput,
} from "./identity/CompleteStaffInviteUseCase.js";
export {
  RemoveStaffAccessUseCase,
  type RemoveStaffAccessInput,
} from "./identity/RemoveStaffAccessUseCase.js";
export {
  RetireStaffAccountUseCase,
  retiredStaffEmail,
  type RetireStaffAccountInput,
} from "./identity/RetireStaffAccountUseCase.js";
export {
  RestoreStaffAccessUseCase,
  type RestoreStaffAccessInput,
} from "./identity/RestoreStaffAccessUseCase.js";
export {
  CreateStaffPasswordResetUseCase,
  type CreateStaffPasswordResetInput,
  type CreateStaffPasswordResetOutput,
} from "./identity/CreateStaffPasswordResetUseCase.js";
export {
  RenewStaffPasswordResetUseCase,
  type RenewStaffPasswordResetInput,
  type RenewStaffPasswordResetOutput,
} from "./identity/RenewStaffPasswordResetUseCase.js";
export {
  CancelStaffPasswordResetUseCase,
  type CancelStaffPasswordResetInput,
} from "./identity/CancelStaffPasswordResetUseCase.js";
export {
  CompleteStaffPasswordResetUseCase,
  type CompleteStaffPasswordResetInput,
  type CompleteStaffPasswordResetOutput,
} from "./identity/CompleteStaffPasswordResetUseCase.js";
export {
  RequestStaffPasswordResetUseCase,
  SELF_SERVICE_RESET_TTL_MINUTES,
  SELF_SERVICE_RESET_COOLDOWN_SECONDS,
  type RequestStaffPasswordResetInput,
} from "./identity/RequestStaffPasswordResetUseCase.js";
export {
  ChangeOwnPasswordUseCase,
  type ChangeOwnPasswordInput,
  type ChangeOwnPasswordOutput,
} from "./identity/ChangeOwnPasswordUseCase.js";
export { StartOwnMfaEnrollmentUseCase, type StartOwnMfaEnrollmentInput } from "./identity/StartOwnMfaEnrollmentUseCase.js";
export {
  ConfirmOwnMfaEnrollmentUseCase,
  type ConfirmOwnMfaEnrollmentInput,
  type ConfirmOwnMfaEnrollmentOutput,
} from "./identity/ConfirmOwnMfaEnrollmentUseCase.js";
export {
  RegenerateOwnRecoveryCodesUseCase,
  type RegenerateOwnRecoveryCodesInput,
  type RegenerateOwnRecoveryCodesOutput,
} from "./identity/RegenerateOwnRecoveryCodesUseCase.js";
export { DisableOwnMfaUseCase, type DisableOwnMfaInput } from "./identity/DisableOwnMfaUseCase.js";
export { STAFF_MFA_CODE_TTL_MINUTES, staffMfaCodeEmail } from "./identity/staffMfaEmail.js";
export { TRUSTED_BROWSER_DAYS } from "./identity/trustedBrowser.js";
export {
  ForgetOwnTrustedBrowsersUseCase,
  type ForgetOwnTrustedBrowsersInput,
} from "./identity/ForgetOwnTrustedBrowsersUseCase.js";

export {
  PROCEDURE_KINDS,
  PROCEDURE_PRICE_BOUNDS,
  PROCEDURE_REQUEST_STATUSES,
  ProcedureKindSchema,
  acceptsPayment,
  type ProcedureKind,
  type ProcedurePrice,
  type ProcedureRequestRef,
  type ProcedureRequestStatus,
} from "./procedure/Procedure.js";
export {
  InvalidProcedurePriceError,
  ProcedureAlreadyOpenError,
  ProcedureEnrollmentNotEligibleError,
  ProcedureNotPayableError,
  ProcedurePriceNotSetError,
  ProcedureRequestNotFoundError,
} from "./procedure/errors.js";
export type { IProcedureRepository, SubmitProcedurePaymentParams } from "./procedure/ProcedureRepository.js";
export { OpenProcedureRequestUseCase, type OpenProcedureRequestInput } from "./procedure/OpenProcedureRequestUseCase.js";
export {
  RequestProcedureReceiptUploadUseCase,
  type RequestProcedureReceiptUploadInput,
  type RequestProcedureReceiptUploadOutput,
} from "./procedure/RequestProcedureReceiptUploadUseCase.js";
export {
  ConfirmProcedureReceiptUploadUseCase,
  type ConfirmProcedureReceiptUploadInput,
} from "./procedure/ConfirmProcedureReceiptUploadUseCase.js";
export {
  RequestManualReceiptUploadUseCase,
  type RequestManualReceiptUploadInput,
  type RequestManualReceiptUploadOutput,
} from "./enrollment/RequestManualReceiptUploadUseCase.js";
export {
  ConfirmManualReceiptUploadUseCase,
  type ConfirmManualReceiptUploadInput,
} from "./enrollment/ConfirmManualReceiptUploadUseCase.js";
export { SubmitProcedurePaymentUseCase, type SubmitProcedurePaymentInput } from "./procedure/SubmitProcedurePaymentUseCase.js";
export { SetProcedurePriceUseCase, type SetProcedurePriceInput } from "./procedure/SetProcedurePriceUseCase.js";

export type {
  FeatureFlagOverride,
  FeatureFlagOverrideView,
} from "./platform/FeatureFlagOverride.js";
export type { IFeatureFlagOverrideRepository } from "./platform/ports/IFeatureFlagOverrideRepository.js";
export { NotAPlatformOwnerError, InvalidPlatformSettingError } from "./platform/errors.js";
export {
  DEMO_ACCESS_KINDS,
  DEMO_TEACHER_ROSTER_SIZE,
  DEMO_UNDELIVERABLE_DOMAIN,
  isUndeliverableDemoAddress,
  type DemoAccessKind,
  type DemoAccessView,
  type DemoCourseOption,
} from "./platform/demo/DemoAccess.js";
export type { DemoKit, DemoKitInput, IDemoAccessRepository, RevokedDemoAccess } from "./platform/demo/IDemoAccessRepository.js";
export {
  DemoAccessNotFoundError,
  DemoCourseUnavailableError,
  DemoEmailInUseError,
  DemoStudentEmailNotGmailError,
} from "./platform/demo/errors.js";
export {
  CreateDemoAccessUseCase,
  RevokeDemoAccessUseCase,
  type CreateDemoAccessInput,
  type RevokeDemoAccessInput,
} from "./platform/demo/DemoAccessUseCases.js";
export {
  BACKUP_KEY_PATTERN,
  BACKUP_CORE_TABLES,
  BACKUP_RESTORE_CHECKS,
  BACKUP_RESTORE_FAILURES,
  BACKUP_RESTORE_STATUSES,
  OPEN_BACKUP_RESTORE_STATUSES,
  backupTakenAt,
  checkRestoredBackup,
  isBackupKey,
  restoreDatabaseName,
  type BackupCoreTable,
  type BackupFile,
  type BackupRestoreCheck,
  type BackupRestoreCheckKey,
  type BackupRestoreFailure,
  type BackupRestoreReport,
  type BackupRestoreStatus,
  type BackupRestoreView,
  type RestoredDatabaseInspection,
} from "./platform/backup/BackupRestore.js";
export {
  BackupNotFoundError,
  BackupRestoreAlreadyOpenError,
  BackupRestoreConfirmationMismatchError,
  BackupRestoreNotConfiguredError,
  BackupRestoreNotDiscardableError,
  BackupRestoreNotFoundError,
} from "./platform/backup/errors.js";
export type { IBackupStore } from "./platform/backup/ports/IBackupStore.js";
export type { IRestoreTarget } from "./platform/backup/ports/IRestoreTarget.js";
export { DumpRestoreError, type DumpRestoreFailure, type IDumpRestorer } from "./platform/backup/ports/IDumpRestorer.js";
export type { ClaimedBackupRestore, IBackupRestoreRepository } from "./platform/backup/ports/IBackupRestoreRepository.js";
export {
  BACKUP_RESTORE_STALE_AFTER_MS,
  DiscardBackupRestoreUseCase,
  GetBackupsOverviewUseCase,
  RequestBackupRestoreUseCase,
  RunNextBackupRestoreUseCase,
  type BackupRestoreCapabilities,
  type BackupsOverview,
  type RunBackupRestoreOutcome,
} from "./platform/backup/BackupRestoreUseCases.js";
export {
  PLATFORM_SETTING_BOUNDS,
  PLATFORM_SETTING_COLUMNS,
  PLATFORM_SETTING_KEYS,
  PLATFORM_NUMBER_KEYS,
  PLATFORM_FLAG_KEYS,
  type PlatformFlagKey,
  type PlatformNumberKey,
  PlatformSettingsChangesSchema,
  platformSettingSchema,
  type PlatformSettingKey,
  type PlatformSettings,
  type PlatformSettingsChanges,
} from "./platform/PlatformSettings.js";
export type { IPlatformSettingsRepository } from "./platform/ports/IPlatformSettingsRepository.js";
export {
  UpdatePlatformSettingsUseCase,
  type UpdatePlatformSettingsInput,
} from "./platform/UpdatePlatformSettingsUseCase.js";
export {
  SetFeatureFlagOverrideUseCase,
  type SetFeatureFlagOverrideInput,
  type SetFeatureFlagOverrideOutput,
} from "./platform/SetFeatureFlagOverrideUseCase.js";

export {
  CatalogEntryKindSchema,
  type CatalogEntryKind,
  type CatalogEntryState,
} from "./catalog/CatalogEntry.js";
export type { ICatalogEntryRepository } from "./catalog/ports/ICatalogEntryRepository.js";
export type {
  IClassGroupDeletionRepository,
  ClassGroupDeleteOutcome,
} from "./catalog/ports/IClassGroupDeletionRepository.js";
export {
  DeleteClassGroupsUseCase,
  CLASS_GROUP_DELETE_BLOCKERS,
  MAX_CLASS_GROUPS_PER_DELETE,
  type ClassGroupDeleteBlocker,
  type DeleteClassGroupsInput,
  type DeleteClassGroupsResult,
} from "./catalog/DeleteClassGroupsUseCase.js";
export {
  CatalogEntryNotFoundError,
  CourseNotFoundError,
  PlanNotFoundError,
  PriceInPastError,
  PeriodNotFoundError,
  CatalogClassGroupNotFoundError,
  InvalidDateRangeError,
  InvalidStatusTransitionError,
  ClassGroupIncompleteError,
  CapacityBelowSeatsTakenError,
  ClassGroupCourseLockedError,
  ClassGroupPlanUnavailableError,
  ClassGroupTeacherUnavailableError,
  ClassGroupTeacherLanguageError,
  PeriodAlreadyDuplicatedError,
  DuplicateSamePeriodError,
  ClassGroupNotFullError,
  WaitlistAlreadyJoinedError,
  WaitlistAlreadyEnrolledError,
  WaitlistStudentNotFoundError,
  WaitlistEntryClosedError,
  WaitlistEntryNotFoundError,
  LandingKeyTakenError,
  CourseCopyNameUnchangedError,
  AssessmentSchemeNotFoundError,
  CourseAssessmentLockedError,
  ModuleMaterialsIncompleteError,
  ModuleMaterialInvalidError,
  ClassroomUrlInvalidError,
  MeetUrlInvalidError,
  ClassGroupModuleOutOfRangeError,
  ClassGroupModuleNotFoundError,
  ClassGroupModuleTakenError,
  ClassGroupModuleAloneError,
  ClassGroupLastModuleError,
  ClassGroupModuleHasStudentsError,
  ClassGroupModuleAmbiguousError,
  ClassGroupFullCourseSplitError,
  LanguageNotFoundError,
  LanguageExistsError,
  LanguageInUseError,
} from "./catalog/errors.js";
export { languageKey, sameLanguage } from "./catalog/courseLanguage.js";
export {
  classGroupOfferKey,
  byClassGroupFillOrder,
  staffOfferKey,
  SEAT_PLACEMENTS,
  type OfferFields,
  type OfferSlot,
  type SeatPlacement,
  type StaffOfferFields,
} from "./catalog/classGroupOffer.js";
export { Language, LanguagePropsSchema, type LanguageProps } from "./catalog/Language.js";
export type { ILanguageRepository } from "./catalog/ports/ILanguageRepository.js";
export { CreateLanguageUseCase, type CreateLanguageInput } from "./catalog/CreateLanguageUseCase.js";
export { RenameLanguageUseCase, type RenameLanguageInput } from "./catalog/RenameLanguageUseCase.js";
export { RetireLanguageUseCase, type RetireLanguageInput } from "./catalog/RetireLanguageUseCase.js";
export {
  AcademicPeriod,
  AcademicPeriodPropsSchema,
  CreateAcademicPeriodSchema,
  UpdateAcademicPeriodSchema,
  type AcademicPeriodProps,
  type CreateAcademicPeriodDTO,
  type UpdateAcademicPeriodDTO,
} from "./catalog/AcademicPeriod.js";
export {
  ClassGroupModule,
  ClassGroupModulePropsSchema,
  CreateClassGroupModuleSchema,
  UpdateClassGroupModuleSchema,
  type ClassGroupModuleField,
  type ClassGroupModuleProps,
  type CreateClassGroupModuleDTO,
  type UpdateClassGroupModuleDTO,
} from "./catalog/ClassGroupModule.js";
export {
  AddClassGroupModuleUseCase,
  UpdateClassGroupModuleUseCase,
  RetireClassGroupModuleUseCase,
  type AddClassGroupModuleInput,
  type UpdateClassGroupModuleInput,
  type RetireClassGroupModuleInput,
} from "./catalog/ClassGroupModuleUseCases.js";
export {
  assertModuleOfCourse,
  assertClassroomLinksOfCourse,
  classroomLinksOf,
  isMissingClassroom,
  taughtModules,
  ClassroomLinkPatchSchema,
  ClassGroup,
  ClassGroupPropsSchema,
  ClassGroupStatusSchema,
  CLASSROOM_HOST,
  classGroupCodeOf,
  CreateClassGroupSchema,
  UpdateClassGroupSchema,
  NEXT_CLASS_GROUP_STATUS,
  normalizePlanIds,
  samePlanIds,
  classGroupSellsPlan,
  normalizeClassroomUrl,
  normalizeMeetUrl,
  MEET_HOST,
  WeekdaySchema,
  WeeklySlotSchema,
  type ClassGroupProps,
  type ClassGroupStatus,
  type ClassroomLink,
  type ClassroomLinkPatch,
  type ClassroomLinks,
  type CreateClassGroupDTO,
  type UpdateClassGroupDTO,
  type WeeklySlot,
} from "./catalog/ClassGroup.js";
export type { IAcademicPeriodRepository } from "./catalog/ports/IAcademicPeriodRepository.js";
export type { IClassGroupRepository } from "./catalog/ports/IClassGroupRepository.js";
export { assertPlansOfCourse } from "./catalog/classGroupPlans.js";
export { CreateAcademicPeriodUseCase, type CreateAcademicPeriodInput } from "./catalog/CreateAcademicPeriodUseCase.js";
export { UpdateAcademicPeriodUseCase, type UpdateAcademicPeriodInput } from "./catalog/UpdateAcademicPeriodUseCase.js";
export { CreateClassGroupUseCase, type CreateClassGroupInput } from "./catalog/CreateClassGroupUseCase.js";
export { UpdateClassGroupUseCase, type UpdateClassGroupInput } from "./catalog/UpdateClassGroupUseCase.js";
export { DuplicateClassGroupsUseCase, type DuplicateClassGroupsInput } from "./catalog/DuplicateClassGroupsUseCase.js";
export {
  AdvanceClassGroupStatusUseCase,
  type AdvanceClassGroupStatusInput,
} from "./catalog/AdvanceClassGroupStatusUseCase.js";
export {
  WaitlistEntry,
  WaitlistEntryPropsSchema,
  WaitlistLeaveReasonSchema,
  StaffWaitlistLeaveReasonSchema,
  type WaitlistEntryProps,
  type WaitlistLeaveReason,
  type StaffWaitlistLeaveReason,
} from "./catalog/WaitlistEntry.js";
export type { IWaitlistRepository, WaitlistStudentStanding } from "./catalog/ports/IWaitlistRepository.js";
export { JoinWaitlistUseCase, type JoinWaitlistInput } from "./catalog/JoinWaitlistUseCase.js";
export { LeaveWaitlistUseCase, type LeaveWaitlistInput } from "./catalog/LeaveWaitlistUseCase.js";
export {
  Plan,
  PlanPrice,
  PLAN_BILLINGS,
  PlanBillingSchema,
  PRICE_PAST_TOLERANCE_MS,
  type PlanBilling,
  type PlanProps,
  type PlanPriceProps,
} from "./catalog/Plan.js";
export type { IPlanRepository } from "./catalog/ports/IPlanRepository.js";
export { CreatePlanUseCase, type CreatePlanInput } from "./catalog/CreatePlanUseCase.js";
export { RenamePlanUseCase, type RenamePlanInput } from "./catalog/RenamePlanUseCase.js";
export { SchedulePlanPriceUseCase, type SchedulePlanPriceInput } from "./catalog/SchedulePlanPriceUseCase.js";
export {
  Course,
  CertificateRuleSchema,
  CourseOptionsSchema,
  CreateCourseSchema,
  LandingCourseKeySchema,
  MODULE_MATERIAL_HOSTS,
  UpdateCourseSchema,
  materialOfModule,
  missingModuleMaterials,
  normalizeModuleMaterials,
  type CertificateRule,
  type CourseProps,
  type CreateCourseDTO,
  type UpdateCourseDTO,
} from "./catalog/Course.js";
export {
  LANDING_COURSE_KEYS,
  isLandingCourseKey,
  type LandingCourseKey,
} from "./catalog/landingCourseKeys.js";
export type { ICourseRepository } from "./catalog/ports/ICourseRepository.js";
export { CreateCourseUseCase, type CreateCourseInput } from "./catalog/CreateCourseUseCase.js";
export {
  DuplicateCourseUseCase,
  type DuplicateCourseInput,
  type DuplicatedPlanInput,
} from "./catalog/DuplicateCourseUseCase.js";
export { UpdateCourseUseCase, type UpdateCourseInput } from "./catalog/UpdateCourseUseCase.js";
export {
  RetireCatalogEntryUseCase,
  type RetireCatalogEntryInput,
  type RetireCatalogEntryOutput,
} from "./catalog/RetireCatalogEntryUseCase.js";
export {
  RestoreCatalogEntryUseCase,
  type RestoreCatalogEntryInput,
  type RestoreCatalogEntryOutput,
} from "./catalog/RestoreCatalogEntryUseCase.js";
export {
  GetCatalogEntryStateUseCase,
  type GetCatalogEntryStateInput,
} from "./catalog/GetCatalogEntryStateUseCase.js";
export {
  PaymentRejectionReasonSchema,
  type PaymentRejectionReason,
  type PaymentDecision,
  type PaymentOrigin,
  type LotSeat,
  type PaymentToSettle,
  type IPaymentSettlementRepository,
} from "./enrollment/PaymentSettlement.js";
export { SettlePaymentUseCase, type SettlePaymentInput, type SettlePaymentOutput } from "./enrollment/SettlePaymentUseCase.js";
export type {
  IReceiptRereadRepository,
  ReceiptRereadResult,
  ReceiptRereadSubject,
} from "./enrollment/ReceiptRereadRepository.js";
export {
  RequestReceiptRereadUseCase,
  type RequestReceiptRereadInput,
  type RequestReceiptRereadOutput,
} from "./enrollment/RequestReceiptRereadUseCase.js";
export {
  RereadReceiptUseCase,
  type RereadReceiptInput,
  type RereadReceiptOutput,
  type RecordReceiptRereadFailureInput,
} from "./enrollment/RereadReceiptUseCase.js";

export {
  PORTAL_ACTIVATION_TTL_DAYS,
  PORTAL_RESET_TTL_MINUTES,
  PORTAL_SIGN_IN_SENTINEL_EMAIL,
  PORTAL_TOKEN_COOLDOWN_SECONDS,
  hashPortalToken,
  newPortalToken,
  parsePortalIdentifier,
} from "./identity/portal/PortalAccess.js";
export type {
  NewPortalToken,
  PortalAccessOutcome,
  PortalAccessState,
  PortalAccessToken,
  PortalAccessTokenPurpose,
  PortalAccount,
  PortalIdentifier,
  PortalIdentity,
  PortalProfile,
} from "./identity/portal/PortalAccess.js";
export type {
  GuardianAccessOutcome,
  PortalGuardianAccessRequest,
  IPortalAccessRepository,
  IPortalLinkBuilder,
  IPortalPasswordSetter,
  IssuePortalTokenRequest,
  PortalAccountProvisioning,
  PortalGuardianProvisioning,
} from "./identity/portal/ports.js";
export { portalCredentialsEmail, portalPasswordResetEmail } from "./identity/portal/portalEmails.js";
export { ResolvePortalSignInEmailUseCase } from "./identity/portal/ResolvePortalSignInEmailUseCase.js";
export { RequestPortalPasswordResetUseCase } from "./identity/portal/RequestPortalPasswordResetUseCase.js";
export { CompletePortalAccessUseCase } from "./identity/portal/CompletePortalAccessUseCase.js";
export { IssuePortalAccessUseCase } from "./identity/portal/IssuePortalAccessUseCase.js";
export type { IssuePortalAccessOutcome, IssueGuardianAccessOutcome } from "./identity/portal/IssuePortalAccessUseCase.js";
export {
  EMAIL_VERIFICATION_CODE_TTL_MINUTES,
  EMAIL_VERIFICATION_MAX_ATTEMPTS,
  EMAIL_VERIFICATION_MAX_SENDS_PER_HOLD,
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
  emailVerificationCodeEmail,
  hashVerificationCode,
  newVerificationCode,
  verificationCodeMatches,
} from "./enrollment/EmailVerification.js";
export type {
  IEmailVerificationRepository,
  IssueEmailVerificationOutcome,
  IssueEmailVerificationRequest,
  LatestEmailVerification,
} from "./enrollment/EmailVerificationRepository.js";
export {
  SendEmailVerificationCodeUseCase,
  type SendEmailVerificationCodeInput,
} from "./enrollment/SendEmailVerificationCodeUseCase.js";
export {
  ConfirmEmailVerificationUseCase,
  type ConfirmEmailVerificationInput,
} from "./enrollment/ConfirmEmailVerificationUseCase.js";
export {
  DocumentTemplateVersion,
  DocumentTemplateVersionPropsSchema,
  type DocumentTemplateDraft,
  type DocumentTemplateIssue,
  type DocumentTemplateVersionProps,
} from "./document/DocumentTemplate.js";
export type { IDocumentTemplateCompiler, IDocumentTemplateRepository } from "./document/ports.js";
export {
  DocumentKindNotFoundError,
  DocumentTemplateDraftMissingError,
  DocumentTemplateHasIssuesError,
  DocumentTemplateNotPublishedError,
} from "./document/errors.js";
export {
  PublishDocumentTemplateUseCase,
  SaveDocumentTemplateDraftUseCase,
  type SaveDocumentTemplateDraftOutput,
} from "./document/DocumentTemplateUseCases.js";
export { LEGAL_IDENTITY } from "./legal/legalIdentity.js";

// The general audit log's vocabulary (OOC-122) — also read raw by apps/app
// through the `@ooc/domain/audit-catalog` subpath.
export {
  AUDIT_ACTION_KEYS,
  AUDIT_ACTIONS,
  AUDIT_ENTITIES,
  AUDIT_FIELD_KEYS,
  AUDIT_FIELDS,
  AUDITED_PLATFORM_SETTINGS,
  CATALOG_KIND_ENTITY,
  auditEntityOf,
  auditFieldsOf,
  storedActionsOf,
} from "./identity/auditCatalog.js";
export type {
  AuditActionKey,
  AuditEntity,
  AuditField,
  AuditStoredAction,
  AuditSubject,
} from "./identity/auditCatalog.js";
export {
  ATTACHMENT_CATEGORIES,
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_DOWNLOAD_URL_SECONDS,
  ATTACHMENT_OWNER_TYPES,
  ATTACHMENT_PENDING_TTL_MS,
  isAttachmentContentType,
  normalizeAttachmentName,
  type AttachmentActor,
  type AttachmentCategory,
  type AttachmentContentType,
  type AttachmentListItem,
  type AttachmentOwner,
  type AttachmentOwnerType,
  type AttachmentRejectionReason,
  type AttachmentSource,
  type AttachmentStaffPolicy,
  type AttachmentStatus,
  type StoredAttachment,
} from "./attachment/Attachment.js";
export {
  AttachmentNotFoundError,
  AttachmentNotUploadedError,
  AttachmentOwnerForbiddenError,
  AttachmentOwnerNotFoundError,
  AttachmentTooLargeError,
  AttachmentUnsupportedTypeError,
} from "./attachment/errors.js";
export type {
  AttachmentInspection,
  IAttachmentOwners,
  IAttachmentRepository,
  IAttachmentStorage,
  NewAttachment,
  UploadedAttachmentFacts,
} from "./attachment/AttachmentPorts.js";
export { AttachmentAccess } from "./attachment/AttachmentAccess.js";
export {
  ConfirmAttachmentUploadUseCase,
  ExpirePendingAttachmentsUseCase,
  ListAttachmentsUseCase,
  OpenAttachmentUseCase,
  RemoveAttachmentUseCase,
  RequestAttachmentUploadUseCase,
  type AttachmentActionInput,
  type ListAttachmentsInput,
  type RequestAttachmentUploadInput,
  type RequestAttachmentUploadOutput,
} from "./attachment/AttachmentUseCases.js";
export {
  hasClassAccess,
  monthlyAccessLock,
  monthlyAmountCents,
  purchasableModules,
  selectPrefix,
  type CoverageStatus,
  type CoveredModule,
  type ModuleAttempt,
  type MonthlyAccessLock,
} from "./enrollment/monthlyModules.js";
export { MonthlyEnrollmentNotFoundError, MonthlyModulesNotForSaleError, MonthlyNotPayableError } from "./monthly/errors.js";
export type {
  IMonthlyPaymentRepository,
  MonthlyPaymentSubmitted,
  SubmitMonthlyPaymentParams,
} from "./monthly/MonthlyPaymentRepository.js";
export {
  ConfirmMonthlyReceiptUploadUseCase,
  monthlyReceiptObjectKey,
  RequestMonthlyReceiptUploadUseCase,
  SubmitMonthlyPaymentUseCase,
  type ConfirmMonthlyReceiptUploadInput,
  type RequestMonthlyReceiptUploadInput,
  type SubmitMonthlyPaymentInput,
} from "./monthly/MonthlyPaymentUseCases.js";
export { monthlyModuleDueEmails } from "./notification/monthlyEmails.js";
export { ACADEMIC_STATUSES, academicStatusOf, type AcademicStatus } from "./freeze/academicStatus.js";
export {
  EnrollmentFreezeConflictError,
  EnrollmentFreezeRefusedError,
  EnrollmentReturnRefusedError,
  type FreezeRefusal,
  type FreezeReturnRefusal,
} from "./freeze/errors.js";
export {
  assertFreezable,
  FREEZE_REASON_MAX_LENGTH,
  FreezeEnrollmentUseCase,
  ListReturnRunsUseCase,
  ReturnFromFreezeUseCase,
  takesBack,
  type FreezeEnrollmentInput,
  type FreezeSource,
  type IEnrollmentFreezeRepository,
  type LiveFreeze,
  type ReturnFromFreezeInput,
  type ReturnRun,
} from "./freeze/FreezeUseCases.js";
export {
  EnrollmentTransferConflictError,
  EnrollmentTransferRefusedError,
  EnrollmentTransferStudentNotFoundError,
  type EnrollmentTransferRefusal,
} from "./transfer/errors.js";
export {
  assertReceivable,
  assertTransferable,
  TRANSFER_REASON_MAX_LENGTH,
  TransferEnrollmentUseCase,
  type IEnrollmentTransferRepository,
  type TransferDestination,
  type TransferEnrollmentInput,
  type TransferEnrollmentOutput,
  type TransferSource,
} from "./transfer/TransferEnrollmentUseCase.js";
export {
  FREEZE_REENGAGEMENT_MONTHS,
  freezeReengagementEmails,
  reengagementMilestone,
  SendFreezeReengagementUseCase,
  type FreezeReengagementMonths,
  type FrozenForReengagement,
  type IFreezeReengagementRepository,
} from "./freeze/reengagement.js";
export {
  courseEndingRenewalEmails,
  limaDayAndHour,
  RENEWAL_DAYS_BEFORE_END,
  RENEWAL_SEND_FROM_HOUR,
  renewalEndDayDueAt,
  SendCourseEndingRenewalUseCase,
  type EndingEnrollment,
  type ICourseEndingRenewalRepository,
} from "./renewal/courseEndingRenewal.js";

export {
  COMPLAINT_PRIVACY_NOTICE_VERSION,
  complaintCodeOf,
  type ComplaintSupplier,
  type FiledComplaint,
  type NewComplaint,
} from "./complaint/Complaint.js";
export type { IComplaintRepository } from "./complaint/ComplaintRepository.js";
export { FileComplaintUseCase, type FileComplaintInput } from "./complaint/FileComplaintUseCase.js";
export { supervisionReportEmail } from "./notification/supervisionReportEmails.js";
export { complaintAnsweredEmails, complaintFiledEmails, type ComplaintEmailFacts } from "./notification/complaintEmails.js";
export {
  COMPLAINT_STATUSES,
  MAX_COMPLAINT_ANSWER_LENGTH,
  businessDaysUntil,
  complaintDueOn,
  complaintMatches,
  complaintStatusOf,
  endOfLimaDay,
  viewOfComplaint,
  type ComplaintListFilters,
  type ComplaintRecord,
  type ComplaintStatus,
  type ComplaintStep,
  type ComplaintStudentLink,
  type ComplaintView,
  type IComplaintInboxRepository,
} from "./complaint/ComplaintInbox.js";
export {
  AnswerComplaintUseCase,
  ComplaintInboxSummaryUseCase,
  GetComplaintUseCase,
  ListComplaintsUseCase,
  ListStudentComplaintsUseCase,
  TakeComplaintUseCase,
  type ComplaintInboxResult,
} from "./complaint/ComplaintInboxUseCases.js";
export {
  ComplaintAlreadyAnsweredError,
  ComplaintAlreadyTakenError,
  ComplaintAnswerRequiredError,
  ComplaintNotFoundError,
} from "./complaint/errors.js";

// Class supervision (OOC-168)
export {
  MAX_SUPERVISION_NOTES_LENGTH,
  MAX_SUPERVISION_SCORE,
  MIN_SUPERVISION_SCORE,
  SUPERVISION_ARRIVALS,
  SUPERVISION_DEVICE_ISSUES,
  changedSupervisionFields,
  hasWrittenFeedback,
  normalizeSupervisionFields,
  type SupervisableModuleRun,
  type SupervisionArrival,
  type SupervisionDeviceIssue,
  type SupervisionFields,
  type SupervisionForm,
  type SupervisionFormCriterion,
  type SupervisionFormGroup,
  type SupervisionRecord,
} from "./supervision/Supervision.js";
export type { ISupervisionRepository } from "./supervision/ports/ISupervisionRepository.js";
// Supervision assignments (OOC-169)
export type {
  AssignableModuleRun,
  AssignableRunFilter,
  AssignedSupervisor,
  CanSupervise,
  StaffAccountRef,
} from "./supervision/Assignment.js";
export type { ISupervisionAssignmentRepository } from "./supervision/ports/ISupervisionAssignmentRepository.js";
// Supervision incidents (OOC-173)
export {
  MAX_INCIDENT_DESCRIPTION_LENGTH,
  MAX_INCIDENT_TYPE_NAME_LENGTH,
  MAX_INCIDENT_TYPE_POINTS,
  MAX_INCIDENT_TYPE_POSITION,
  changedIncidentFields,
  changedIncidentTypeFields,
  normalizeIncidentFields,
  normalizeIncidentTypeFields,
  type IncidentFields,
  type IncidentFilter,
  type IncidentRecord,
  type IncidentSummary,
  type IncidentType,
  type IncidentTypeFields,
} from "./supervision/Incident.js";
export type { ISupervisionIncidentRepository } from "./supervision/ports/ISupervisionIncidentRepository.js";
export type { ISupervisionRiskRepository, RiskClosedMonth } from "./supervision/ports/ISupervisionRiskRepository.js";
export {
  CorrectIncidentUseCase,
  CreateIncidentTypeUseCase,
  GetIncidentUseCase,
  ListIncidentTypesUseCase,
  ListIncidentsUseCase,
  RecordIncidentUseCase,
  RetireIncidentTypeUseCase,
  RetireIncidentUseCase,
  UpdateIncidentTypeUseCase,
} from "./supervision/SupervisionIncidentUseCases.js";
// Risk pyramid (OOC-214)
export {
  AdjustRiskLevelUseCase,
  CloseRiskMonthUseCase,
  GetRiskMonthUseCase,
  GetRiskRulesUseCase,
  ListRiskAdjustmentsUseCase,
  ListRiskIncidentsUseCase,
  UpdateRiskRulesUseCase,
  type RiskMonthView,
  type RiskRowView,
} from "./supervision/SupervisionRiskUseCases.js";
export {
  DEFAULT_RISK_RULES,
  MAX_RISK_REASON_LENGTH,
  RISK_LEVELS,
  RISK_MONTH,
  RISK_RULE_BOUNDS,
  RISK_TRENDS,
  changedRiskRules,
  computeRiskMonth,
  limaMonth,
  normalizeRiskRules,
  previousMonth,
  riskRank,
  supervisionRiskPoints,
  type RiskAdjustment,
  type RiskCalcNote,
  type RiskFailure,
  type RiskIncidentInput,
  type RiskLevel,
  type RiskMonthIncident,
  type RiskMonthSnapshot,
  type RiskRow,
  type RiskRules,
  type RiskSupervisionInput,
  type RiskTeacher,
  type RiskTrend,
} from "./supervision/riskPyramid.js";
// The supervisor's day (OOC-172)
export {
  blocksOfSlot,
  blockWindow,
  slotInBlockWindow,
  type BlockWindow,
  buildAgenda,
  hasClassOn,
  weekdayOf,
  type Agenda,
  type AgendaEntry,
  type AgendaRun,
  type Weekday,
} from "./supervision/agenda.js";
export {
  ChangeSupervisionAssignmentsUseCase,
  ListAssignableRunsUseCase,
  type ListAssignableRunsInput,
  ListSupervisorsUseCase,
  type ChangeSupervisionAssignmentsInput,
} from "./supervision/SupervisionAssignmentUseCases.js";
export {
  CorrectSupervisionUseCase,
  GetCurrentSupervisionFormUseCase,
  GetSupervisionAgendaUseCase,
  GetSupervisionBlocksUseCase,
  GetSupervisionUseCase,
  ListSupervisableModuleRunsUseCase,
  ListSupervisionTeachersUseCase,
  ListSupervisionsUseCase,
  MAX_SUPERVISION_BLOCKS,
  RecordSupervisionUseCase,
  RetireSupervisionUseCase,
  UpdateSupervisionBlocksUseCase,
  type CorrectSupervisionInput,
  type ListSupervisionsInput,
  type RecordSupervisionInput,
} from "./supervision/SupervisionUseCases.js";
export {
  SupervisionAlreadyRecordedError,
  SupervisionBlocksInvalidError,
  SupervisionFieldInvalidError,
  SupervisionFormMissingError,
  SupervisionIncidentDateInFutureError,
  SupervisionIncidentFieldInvalidError,
  SupervisionIncidentNotFoundError,
  SupervisionIncidentTeacherNotEligibleError,
  SupervisionIncidentTypeLastError,
  SupervisionIncidentTypeNameTakenError,
  SupervisionIncidentTypeNotFoundError,
  SupervisionModuleRunNotAssignableError,
  SupervisionModuleRunNotSupervisableError,
  SupervisionNotFoundError,
  SupervisionRiskFieldInvalidError,
  SupervisionReportTopicFieldInvalidError,
  SupervisionRiskMonthClosedError,
  SupervisionRiskMonthInvalidError,
  SupervisionRiskMonthNotClosableError,
  SupervisionRiskRulesInvalidError,
  SupervisionRiskTeacherNotInMonthError,
  SupervisionScoresMismatchError,
  SupervisionSessionDateInFutureError,
  SupervisionSupervisorNotEligibleError,
} from "./supervision/errors.js";
// Teacher reports of the supervision (OOC-174)
export { normalizeForMatch, parseSupervisionNotes, type ParsedNotes, type ReportPoint } from "./supervision/report/reportText.js";
export {
  MAX_REPORT_TOPIC_KEYWORDS,
  MAX_REPORT_TOPIC_KEYWORD_LENGTH,
  MAX_REPORT_TOPIC_NAME_LENGTH,
  MAX_REPORT_TOPIC_POSITION,
  REPORT_SUMMARY_TOPICS,
  keywordMatches,
  normalizeReportTopicFields,
  topTopics,
  topicOf,
  type ReportTopic,
  type ReportTopicFields,
} from "./supervision/report/reportTopics.js";
export {
  SupervisionReportDataSchema,
  buildSupervisionReport,
  moduleLabelOf,
  qualifySupervisions,
  reportInputKey,
  scheduleForDay,
  type ModuleLabels,
  type QualifiedSupervision,
  type ReportCard,
  type SupervisionReportData,
} from "./supervision/report/SupervisionReport.js";
export type {
  ISupervisionReportRepository,
  MonthReportSend,
  ReportTeacher,
  ReportTeacherContact,
  SentReport,
  StoredReport,
} from "./supervision/ports/ISupervisionReportRepository.js";
export {
  RETRYABLE_DELIVERIES,
  reportDeliveryOf,
  reportSendStateOf,
  type ReportDelivery,
  type ReportSendRecord,
  type ReportSendState,
} from "./supervision/report/reportSends.js";
export {
  CreateReportTopicUseCase,
  GenerateSupervisionReportsUseCase,
  GetOwnSupervisionReportUseCase,
  GetSupervisionReportUseCase,
  ListOwnSupervisionReportsUseCase,
  ListReportTopicsUseCase,
  ListSupervisionReportsUseCase,
  RegenerateSupervisionReportUseCase,
  RetireReportTopicUseCase,
  SendSupervisionReportProofUseCase,
  SendSupervisionReportUseCase,
  SendSupervisionReportsUseCase,
  UpdateReportTopicUseCase,
  type SupervisionReportMonthView,
  type SupervisionReportRow,
} from "./supervision/SupervisionReportUseCases.js";
export {
  SupervisionReportAlreadySentError,
  SupervisionReportTeacherWithoutEmailError,
  SupervisionReportEmptyError,
  SupervisionReportMonthInvalidError,
  SupervisionReportMonthOpenError,
  SupervisionReportNotFoundError,
  SupervisionReportTopicLastError,
  SupervisionReportTopicNameTakenError,
  SupervisionReportTopicNotFoundError,
} from "./supervision/errors.js";
// Supervision metrics panel (OOC-175)
export {
  EMPTY_MONTH_ANALYSIS,
  INSTITUTIONAL_PERCENT_BOUNDS,
  MAX_MONTH_ANALYSIS_LENGTH,
  METRICS_TREND_MONTHS,
  MONTH_ANALYSIS_FIELDS,
  changedMonthAnalysis,
  computeMetricsMonth,
  computeTrend,
  isInstitutional,
  monthTotals,
  monthsEnding,
  normalizeInstitutionalPercent,
  normalizeMonthAnalysis,
  toSupervisionLine,
  type MetricsActivityInput,
  type MetricsCriterion,
  type MetricsGroup,
  type MetricsLineInput,
  type MetricsModuleCount,
  type MetricsMonthResult,
  type MetricsMonthTotals,
  type MetricsRules,
  type MetricsStrength,
  type MetricsSupervisionInput,
  type MetricsSupervisionLine,
  type MetricsSupervisorCount,
  type MetricsTrendSupervisor,
  type MetricsWeakness,
  type MonthAnalysisField,
  type MonthAnalysisFields,
} from "./supervision/metrics.js";
export type { ISupervisionMetricsRepository, StoredMonthAnalysis } from "./supervision/ports/ISupervisionMetricsRepository.js";
export {
  GetMetricsMonthUseCase,
  GetMetricsSettingsUseCase,
  GetMonthAnalysisUseCase,
  GetMyMetricsUseCase,
  ListSupervisorSupervisionsUseCase,
  UpdateMetricsSettingsUseCase,
  UpdateMonthAnalysisUseCase,
  type MetricsMonthView,
  type MonthAnalysisView,
  type MyMetricsView,
} from "./supervision/SupervisionMetricsUseCases.js";
export {
  SupervisionMetricsAnalysisInvalidError,
  SupervisionMetricsMonthInvalidError,
  SupervisionMetricsSettingsInvalidError,
} from "./supervision/errors.js";

export { isAlmostFull, almostFullEmails, ALMOST_FULL_STATUSES } from "./catalog/almostFull.js";
export type { AlmostFullClassGroupFacts, AlmostFullRecipient } from "./catalog/almostFull.js";

// The students' survey of their teacher (OOC-165)
export {
  MAX_SURVEY_COMMENT_LENGTH,
  SURVEY_OPENS_AT_HOUR,
  SURVEY_OVERALL_LOWEST,
  SURVEY_RULE_BOUNDS,
  SURVEY_SCORE_MAX,
  SURVEY_SCORE_MIN,
  SURVEY_TEACHER_LOWEST,
  changedSurveyRules,
  computeSurveyMetrics,
  isSurveyOpen,
  normalizeSurveyAnswer,
  normalizeSurveyRules,
  openSurveyEndDays,
  surveyItemKeys,
  surveyOpenEmails,
  surveyWindow,
  type SurveyAnswer,
  type SurveyForm,
  type SurveyGroup,
  type SurveyItem,
  type SurveyItemAverage,
  type SurveyMetricsMonth,
  type SurveyMetricsResponseInput,
  type SurveyRespondent,
  type SurveyRuleField,
  type SurveyRules,
  type SurveyTeacherMetrics,
  type SurveyText,
  type SurveyTotals,
} from "./survey/studentSurvey.js";
export type {
  IStudentSurveyRepository,
  PortalSurveyCandidate,
  SurveyCandidate,
} from "./survey/ports/IStudentSurveyRepository.js";
export {
  GetSurveyMetricsUseCase,
  GetSurveyRulesUseCase,
  ListPortalSurveysUseCase,
  SendSurveyInvitationsUseCase,
  SubmitSurveyAnswerUseCase,
  UpdateSurveyRulesUseCase,
  type PortalSurvey,
  type PortalSurveysView,
  type SurveyMetricsView,
} from "./survey/StudentSurveyUseCases.js";
export {
  StudentSurveyAlreadyAnsweredError,
  StudentSurveyAnswerInvalidError,
  StudentSurveyFormMissingError,
  StudentSurveyNotOpenError,
  StudentSurveyOutdatedError,
  StudentSurveyRulesInvalidError,
} from "./survey/errors.js";
