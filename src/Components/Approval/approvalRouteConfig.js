import { isCrossTradeJob } from "./utils/jobContextUtils";
import { jobPagesOpenViewOnly } from "../../utils/efpAccess";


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
    check: ({ roles }) => roles.isCS,
  },

  "cs-hod-approval": {
    label: "CS HOD Approval",
    role: "CS HOD",
    hasRole: (roles) => roles.isCSHOD,
    allowedStages: ["5", "6", "7","4","9"],
    // A user with EFP roles also needs the CS HOD role; everyone else as before
    check: ({ user, jobData, roles }) =>
      !!jobData?.cs_hod &&
      String(user?.id) === String(jobData?.cs_hod) &&
      (!user?.efp_access?.flags || roles.isCSHOD),
  },

  "accounts": {
    label: "Accounts",
    role: "Accountant",
    hasRole: (roles) => roles.isAccountsTeam,
    allowedStages: ["6", "7","9","5","4","8","10","2","3","1"],
    check: ({ roles, jobData }) =>
      roles.isAccountsTeam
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
  if (routeKey === "cs-hod-approval") return "only the CS HOD selected on this job can take action here.";
  return `this job is not waiting for ${role}.`;
};
