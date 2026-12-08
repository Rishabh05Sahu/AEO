export { checkSnapshotClaims, type CheckOutcome } from "./check-answer";
export { createClaim, deleteClaim, MAX_ACTIVE_CLAIMS, setClaimActive } from "./claims.service";
export { checkAnswersJob, CLAIM_TYPES } from "./factcheck.schema";
export { getFactCheck, requestClaimCheck, setIssueStatus } from "./factcheck.service";
export { excerptKey, severityFor, type Severity } from "./severity";
export { verifyJudgements } from "./verify-judgements";
