/*
 * The EFP role a page acts as, sent as `acting_role` with approve / reject.
 *
 * A user can hold several roles (say Sales HOD + CS Team + CNF Team). Without this the backend
 * checked them in a fixed order, so a CS Team submit by a user who is also Sales HOD was saved
 * as the Sales HOD approval and the CS step stayed pending. With it, the action is taken as the
 * role of the page the user is on (backend: liner/efp_access/acting_role.py). A role the user
 * does not hold is ignored there, so sending it is always safe.
 */
export const ACTING_ROLES = {
  SALES_HOD: "Sales HOD",
  CS_TEAM: "CS Team",
  CS_HOD: "CS HOD",
  CNF_TEAM: "CNF Team",
  ACCOUNTANT: "Accountant",
};

/** Dashboard view keys (the `?as=` of its links) the backend also understands. */
const VIEW_KEYS = ["sales_exec", "sales_hod", "cs", "cs_hod", "cnf", "accounts"];

export const withActingRole = (payload, role) => (role ? { ...payload, acting_role: role } : payload);

/** The acting role a dashboard `?as=` value stands for, or undefined. */
export const actingRoleFromView = (view) => (VIEW_KEYS.includes(view) ? view : undefined);
