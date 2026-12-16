import { hasOptionalCsHod, isCrossTradeJob, isWithAccounts, isWithCsHod } from "./utils/jobContextUtils";
import { jobPagesOpenViewOnly } from "../../utils/efpAccess";


/**
 * The CS HOD and Accounts pages act only while the job is with them. Once they reject (or
 * approve) it, the job is someone else's and the page opens view-only: only Cancel works.
 * Read from pending_with, not from a "...-REJECTED" status: a job Accounts sent back to the CS
 * HOD is ACCOUNTS-REJECTED and still the CS HOD's to act on. Where view-only is off on the
 * server, the pages open as before rather than "Not Authorized".
 */
const isTheirTurn = (user, isWithThem) => !jobPagesOpenViewOnly(user) || isWithThem;

const isJobsCsHod = ({ user, jobData, roles }) =>
  !!jobData?.cs_hod &&
  String(user?.id) === String(jobData?.cs_hod) &&
  (!user?.efp_access?.flags || roles.isCSHOD);

/**
 * Liner / Cross Trade: while the job is with the CS HOD, CS Team may still Save its details
 * (CsDocuments locks the rest). Only for a user holding CS Team: the server refuses a CS HOD's
 * Save of job details.
 */
const csTeamMaySave = ({ user, jobData, roles }) =>
  hasOptionalCsHod(jobData) &&
  (user?.efp_access?.flags
    ? (user.efp_access.roles || []).some((role) => role?.name === "CS Team")
    : roles.isCS && !roles.isHOD);

// role / hasRole: the EFP role that acts on the page, for the view-only banner (viewOnlyReason)
export const APPROVAL_ROUTE_CONFIG = {
  "cs-update": {
    label: "CS Update",
    role: "CS Team",
    hasRole: (roles) => roles.isCS,
    allowedStages: ["2","3"],
    check: ({ roles, jobData }) =>
      roles.isCS,
  },

  "hod-review": {
    label: "HOD Review",
    role: "Sales HOD",
    hasRole: (roles) => roles.isSalesHOD,
    allowedStages: ["2"],
    check: ({ roles, jobData }) =>
      !jobData?.is_hod_approved &&
      (roles.isSalesHOD || roles.isAdmin),
  },

  "cnf-update": {
    label: "CNF Update",
    role: "CNF Team",
    hasRole: (roles) => roles.isCNF,
    allowedStages: ["2", "3","4", "5", "6", "7","9","8"],
    // Cross Trade has no CNF stage
    check: ({ roles, jobData }) => roles.isCNF && !isCrossTradeJob(jobData),
  },

  "cs-documents": {
    label: "CS Documents",
    role: "CS Team",
    hasRole: (roles) => roles.isCS,
    allowedStages: ["4","5", "6", "7","9", "8","10",'2','3'],
    // Once CS Team has submitted the job to the CS HOD, CS Team only looks (view-only):
    // no Submit / Reject / uploads until the job comes back to CS Team. Liner / Cross Trade: Save works.
    check: ({ user, roles, jobData }) =>
      roles.isCS && (!isWithCsHod(jobData) || csTeamMaySave({ user, jobData, roles })),
  },

  "cs-hod-approval": {
    label: "CS HOD Approval",
    role: "CS HOD",
    hasRole: (roles) => roles.isCSHOD,
    allowedStages: ["5", "6", "7","4","9"],
    // A user with EFP roles also needs the CS HOD role; everyone else as before
    check: ({ user, jobData, roles }) =>
      isJobsCsHod({ user, jobData, roles }) && isTheirTurn(user, isWithCsHod(jobData)),
  },

  "accounts": {
    label: "Accounts",
    role: "Accountant",
    hasRole: (roles) => roles.isAccountsTeam,
    allowedStages: ["6", "7","9","5","4","8","10","2","3","1"],
    check: ({ user, roles, jobData }) =>
      roles.isAccountsTeam && isTheirTurn(user, isWithAccounts(jobData)),
    //  &&
    //   (jobData?.current_stage === "6" || (jobData?.current_stage === "7")||(jobData?.current_stage === "9")||(jobData?.current_stage === "5")),
  },
};

/**
 * Why this user may look at the page but not act on it, or null when it must not open at all:
 * view-only is off on this server, or a Cross Trade job, which has no CNF step.
 */
export const viewOnlyReason = ({ routeKey, user, jobData, roles }) => {
  if (!jobPagesOpenViewOnly(user)) return null;
  if (routeKey === "cnf-update" && isCrossTradeJob(jobData)) return null;
  const { role, hasRole } = APPROVAL_ROUTE_CONFIG[routeKey];
  if (!hasRole(roles)) return `you need the ${role} role to take action here.`;
  if (routeKey === "cs-hod-approval" && !isJobsCsHod({ user, jobData, roles }))
    return "only the CS HOD selected on this job can take action here.";
  if ((routeKey === "cs-hod-approval" || routeKey === "accounts") && jobData?.pending_with) {
    const team = routeKey === "accounts" ? "Accounts" : "the CS HOD";
    return `this job is not with ${team} now (pending with: ${jobData.pending_with}).`;
  }
  if (routeKey === "cs-documents" && isWithCsHod(jobData)) return "this job is with the CS HOD for approval.";
  return `this job is not waiting for ${role}.`;
};
