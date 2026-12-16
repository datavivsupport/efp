import apiClient from "../api/apiclient";

/**
 * EFP role access (backend: dms-app liner/efp_access).
 *
 * `user.efp_access` is the answer of /liner/efp-access/me/:
 *   workflow_roles  EFP roles decide job actions on this server (switch EFP_WORKFLOW_ROLES)
 *   flags           computeUserRoles flags from the user's EFP roles; null when the user has none
 *                   (or is an admin) and the old role / department rules apply
 */
export const EFP_HODS_URL = "/liner/efp-access/hods/";

/** The user with `efp_access` added. If the call fails the old rules apply: login never waits on this. */
export const withEfpAccess = async (user) => {
  try {
    const res = await apiClient.get("/liner/efp-access/me/", { skipErrorHandler: true });
    return { ...user, efp_access: res.data?.data ?? null };
  } catch {
    return { ...user, efp_access: null };
  }
};

/** Job pages open view-only, instead of "Not Authorized", for users without the page's role. */
export const jobPagesOpenViewOnly = (user) => user?.efp_access?.workflow_roles === true;

/**
 * Holds the CS HOD role without CS Team: works on the CS HOD page only, so the CS Team pages
 * (cs-update, cs-documents) send them there. False when the old rules apply to the user.
 */
export const isCsHodOnly = (user) => {
  if (!user?.efp_access?.flags) return false;
  const held = (user.efp_access.roles || []).map((role) => role?.name);
  return held.includes("CS HOD") && !held.includes("CS Team");
};
