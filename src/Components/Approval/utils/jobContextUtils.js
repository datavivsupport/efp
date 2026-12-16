
const JOB_TYPE_CONFIG = {
  LINER:       ["LINER"],
  CROSS_TRADE: ["CROSS_TRADE", "CROSS TRADE"],
  FORWARDING:  ["FORWARDING"],
  OTHERS:      ["OTHERS"],
};

const matchJobType = (jobTypeUpper, keywords) =>
  keywords.some((kw) => jobTypeUpper.includes(kw));


export const isSalesOwnerOfJob = (jobData, user) => {
  if (!jobData || !user) return false;
  const creatorId =
    jobData.created_by_user ??
    (jobData.approval_history || []).find((h) => h.stage === "Sales Created")?.updated_by_user;
  if (creatorId != null && user.id != null && String(creatorId) === String(user.id)) return true;
  const fullName = `${user.first_name || ""} ${user.last_name || ""}`.trim().toLowerCase();
  if (!fullName) return false;
  // List rows (dashboard) only carry created_by_name, so match that as well
  return [jobData.name_of_executive, jobData.created_by_name]
    .some((n) => String(n || "").trim().toLowerCase() === fullName);
};


/**
 * A Liner / Cross Trade job CS rejected (Liner: or CNF) is back at stage 1 with its Sales
 * Executive, who re-verifies and resubmits it, or closes it, on the Sales Input page.
 */
export const isRejectedToSalesExecutive = (jobData) => {
  const status = String(jobData?.status || "").toUpperCase();
  const jobTypeUpper = String(jobData?.job_type || "").toUpperCase();
  // Forwarding rejections follow the Liner process (backend liner/forwarding.py reject)
  const isLiner = matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.LINER)
    || matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.FORWARDING);
  if (status === "CS-REJECTED") return isLiner || matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.CROSS_TRADE);
  if (status === "CNF-REJECTED") return isLiner;
  return false;
};

/**
 * Where that Sales Executive works on such a job - the Sales Input page, opened editable -
 * or null for anyone else / any other job. Links resolve straight to it (resolveApprovalRoute);
 * the Approval page forwards there for links that carry only the job id (email, notifications).
 * The job's chosen CS HOD is never sent there, even when they also match as its sales owner.
 */
export const salesReverifyPath = (jobData, user) => {
  if (!jobData?.id || !isRejectedToSalesExecutive(jobData)) return null;
  if (String(jobData?.cs_hod ?? "") === String(user?.id ?? "")) return null;
  return isSalesOwnerOfJob(jobData, user) ? `/sales-input?id=${jobData.id}&view=1` : null;
};

export const isSalesHodOfJob = (jobData, user) => {
  const fullName = `${user?.first_name || ""} ${user?.last_name || ""}`.trim().toLowerCase();
  return !!fullName && String(jobData?.sales_hod || "").trim().toLowerCase() === fullName;
};


export const getShipmentRemarks = (jobData) => {
  if (jobData?.remarks) return jobData.remarks;
  const entry = [...(jobData?.approval_history || [])].reverse()
    .find((h) => /^sales (created|re-?submit)/i.test(h?.stage || ""));
  const text = String(entry?.remarks || "").trim();
  return text && text.toLowerCase() !== "job created and submitted" ? text : "";
};

/** True when the job's status is any rejection (CS-REJECTED, ACCOUNTS-REJECTED, rejected, ...). */
export const isJobRejected = (jobData) => /REJECTED/i.test(String(jobData?.status || ""));

/**
 * Why the job was rejected: the job's own rejection_remarks when the API sends them,
 * else the remarks on the latest REJECTED history row (every reject writes one).
 */
export const getRejectionReason = (jobData) => {
  if (String(jobData?.rejection_remarks || "").trim()) return jobData.rejection_remarks;
  const latest = [...(jobData?.approval_history || [])]
    .filter((h) => String(h?.status || "").toUpperCase() === "REJECTED")
    .sort((a, b) => new Date(b?.created_at || 0) - new Date(a?.created_at || 0))[0];
  const text = String(latest?.remarks || "").trim();
  return text && text.toUpperCase() !== "N/A" ? text : "";
};

/** True for a Cross Trade job — for pages that don't build the full job context. */
export const isCrossTradeJob = (jobData) =>
  matchJobType((jobData?.job_type || "").toUpperCase(), JOB_TYPE_CONFIG.CROSS_TRADE);

/**
 * The job is waiting for the CS HOD: CS Team has submitted it (stage 5, or a re-approval at
 * stage 6 / 7). Read from the backend's pending_with, with the same rule as the dashboard
 * (liner/dms_dashboard/stages.py _names_cs_hod): it names CS and HOD, and not Sales.
 */
export const isWithCsHod = (jobData) => {
  const text = String(jobData?.pending_with || "").toUpperCase();
  return /\bCS\b/.test(text) && /\bHOD\b/.test(text) && !text.includes("SALES");
};

/** Liner / Cross Trade: the CS HOD is optional, so one can be selected or changed while the job is with Accounts. */
export const hasOptionalCsHod = (jobData) => {
  const jobTypeUpper = String(jobData?.job_type || "").toUpperCase();
  return matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.LINER) || matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.CROSS_TRADE);
};

/** The job is waiting for Accounts (backend pending_with; same test as AccountsUpdate). */
export const isWithAccounts = (jobData) =>
  String(jobData?.pending_with || "").toLowerCase().includes("accounts");

/**
 * ─── TERMINAL STATUSES ───────────────────────────────────────────────────────
 * Statuses that mean the job is closed and no further action is possible.
 */
export const TERMINAL_STATUSES = ["rejected", "REJECTED-CLOSED", "Completed", "completed"];


const COMPLETED_PENDING_WITH = ["COMPLETED", "WORKFLOW COMPLETED"];

export const isWorkflowCompleted = (jobData) =>
  COMPLETED_PENDING_WITH.includes(String(jobData?.pending_with || "").trim().toUpperCase()) ||
  String(jobData?.status || "").toLowerCase() === "completed";

/** Stage as a number — "4B" counts as 4. */
const stageNumber = (jobData) => parseInt(jobData?.current_stage, 10) || 0;



/** CS has submitted LPO / Invoice to the CS HOD — the job has left stage 4. */
export const isCsDocumentsSubmitted = (jobData) =>
  stageNumber(jobData) >= 5 || isWorkflowCompleted(jobData);

export const isCnfSubmitted = (jobData) =>
  (stageNumber(jobData) === 2 && !!jobData?.is_cnf_loadlist_uploaded) ||
  stageNumber(jobData) >= 4 ||
  isWorkflowCompleted(jobData);

/**
 * Derives job-type flags, stage flags, and stage-2 gate logic.
 *
 * @param {object} opts
 * @param {object} opts.jobData          - API job record
 * @param {string|null} opts.id          - URL search param (null = master/view-only mode)
 * @param {object} opts.user             - logged-in user
 * @param {array}  opts.approvalHistory  - sorted approval history
 * @param {object} opts.roles            - role flags from computeUserRoles()
 */
export const computeJobContext = ({ jobData, id, user, approvalHistory, roles }) => {
  const { isCS, isAdmin, userFullName } = roles;

  // ── Stage ──────────────────────────────────────────────────────────────────
  const currentStage = String(jobData?.current_stage || "1");

  // ── Creator detection ──────────────────────────────────────────────────────
  const creatorUserId =
    jobData?.created_by_user ||
    approvalHistory.find((h) => h.stage === "Sales Created")?.updated_by_user;
  const isCreator = !!(creatorUserId && creatorUserId === user?.id);

  // ── Job type flags (extend JOB_TYPE_CONFIG above to add new types) ─────────
  const jobTypeUpper = (jobData?.job_type || "").toUpperCase();
  const isLiner      = matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.LINER);
  const isCrossTrade = matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.CROSS_TRADE);
  const isForwarding = matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.FORWARDING);
  const isOthers     = matchJobType(jobTypeUpper, JOB_TYPE_CONFIG.OTHERS);
  const isMasterMode = !id;

  // Extended workflow = Cross Trade or Forwarding (9-stage flow)
  const isExtended = isCrossTrade || isForwarding;

  // ── Terminal state ─────────────────────────────────────────────────────────
  const isTerminal =
    (jobData?.status === "approved" && !isExtended && !isLiner) ||
    TERMINAL_STATUSES.includes(jobData?.status) ||
    currentStage === "9";

  // ── Stage shortcuts ────────────────────────────────────────────────────────
  const isStage2 = currentStage === "2";
  const isStage3 = currentStage === "3";

  const isAccountsStage = (isLiner || isExtended)
    ? currentStage === "6"
    : isOthers
    ? currentStage === "7"
    : false;

  const isForwardingStage5 = isForwarding && currentStage === "5";

  const isCNFStage = (isLiner || isExtended || isForwarding)
    ? currentStage === "3"
    : false;

  const isCSHODStage = (isLiner || isExtended) ? currentStage === "5" : false;

  // ── CS HOD gate: only the user whose ID matches cs_hod field can approve ─────
  const isThisJobsCSHOD =
    !!jobData?.cs_hod &&
    String(user?.id) === String(jobData?.cs_hod);
 
  const stage2 = {
    // True when the current user is the named Sales HOD for this specific job
    isThisJobsHOD:
      isStage2 &&
      !jobData?.is_hod_approved &&
      jobData?.sales_hod?.toLowerCase().trim() === userFullName?.toLowerCase().trim(),

 
    csCanAct: isStage2 && isCS && !jobData?.is_cs_updated,

 
    creatorLocked: isCreator && jobData?.status !== "draft",
  };
 
  const isCSDoneWaitingHOD =
    isStage2 && isCS && !isAdmin &&
    !!jobData?.is_cs_updated && !jobData?.is_hod_approved;

  // Approve/Reject buttons are hidden when this user has nothing to do at stage 2
  const isStage2ButtonsHidden =
    isStage2 &&
    !isAdmin &&
    ((isCS && !stage2.csCanAct) || (!isCS && !stage2.isThisJobsHOD));

  return {
    currentStage,
    isCreator,
    isLiner,
    isCrossTrade,
    isForwarding,
    isOthers,
    isMasterMode,
    isExtended,
    isTerminal,
    isStage2,
    isStage3,
    isAccountsStage,
    isForwardingStage5,
    isCNFStage,
    isCSHODStage,
    stage2,
    isStage2ButtonsHidden,
    isCSDoneWaitingHOD,
    isThisJobsCSHOD,
  };
};
