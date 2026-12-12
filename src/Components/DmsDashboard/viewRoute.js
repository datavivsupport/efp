import { isCrossTradeJob, salesReverifyPath } from "../Approval/utils/jobContextUtils";

/*
 * Where the DMS dashboard's View button opens a job: the page of the view (role) selected in
 * the dashboard's dropdown, not a page worked out from all of the user's roles
 * (resolveApprovalRoute, still used by the other dashboards and links).
 *
 * The selected role's page opens even when the job is not at that role's step: the page's own
 * guard (ProtectedApprovalRoute) then shows it view-only or "Not Authorized".
 *
 * `job` holds the fields dashboardModel routeFields gives: id, job_type, status, current_stage,
 * created_by_user, created_by_name, cs_hod, sales_hod, is_hod_approved.
 */

/** The Sales Input details page, marked as opened from the dashboard as `view` (see Approval.jsx). */
const detailsPath = (id, view) => `/approval?id=${id}&as=${encodeURIComponent(view || "")}`;

const isJobType = (job, type) => String(job?.job_type || "").toUpperCase() === type;

export const resolveViewRoute = (view, job, user) => {
  const id = job?.id;

  // OTHERS has no role pages: every view opens the details page.
  if (isJobType(job, "OTHERS")) return detailsPath(id, view);

  const stage = String(job?.current_stage || "1");

  switch (view) {
    case "sales_exec":
      // Rejected back to its Sales Executive: re-verify on Sales Input.
      return salesReverifyPath(job, user) || detailsPath(id, view);
    case "sales_hod":
      return `/approval/${id}/hod-review`;
    case "cs":
      // Same split as the CS rule in resolveApprovalRoute: booking update at stage 2 (Liner: 2-3), documents after.
      return stage === "2" || (stage === "3" && isJobType(job, "LINER"))
        ? `/approval/${id}/cs-update`
        : `/approval/${id}/cs-documents`;
    case "cnf":
      // Cross Trade has no CNF step, so no CNF page.
      return isCrossTradeJob(job) ? detailsPath(id, view) : `/approval/${id}/cnf-update`;
    case "cs_hod":
      return `/approval/${id}/cs-hod-approval`;
    case "accounts":
      return `/approval/${id}/accounts`;
    default:
      return detailsPath(id, view);
  }
};
