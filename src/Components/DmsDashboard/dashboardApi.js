import apiClient from "../../api/apiclient";

/*
 * DMS dashboard API (backend: dms-app liner/dms_dashboard, see its FRONTEND_GUIDE.md).
 *
 *   views/            the dashboard views the logged-in user may open
 *   jobs/?view=...    every job of one view, already scoped to the user
 *
 * Cards, charts, filters and paging are worked out here from the job list
 * (dashboardModel.js), so a filter change never calls the API again.
 *
 * These calls skip apiClient's global error toasts (skipErrorHandler): the page shows each
 * failure once, in place, with a Retry button - see describeDashboardError.
 * They give up after TIMEOUT_MS, so a hung server ends in a message, not an endless spinner.
 */

const BASE = "/liner/dms-dashboard";
const TIMEOUT_MS = 30000;
const OWN_ERRORS = { skipErrorHandler: true, timeout: TIMEOUT_MS };

/**
 * The response envelope's `data`. A 200 whose body is not the API's JSON - an HTML page from a
 * proxy or web server that does not know the API - fails here as BAD_RESPONSE, instead of
 * reaching the page as "no data".
 */
const unwrap = (res) => {
  const body = res?.data;
  if (body && typeof body === "object" && body.data && typeof body.data === "object") return body.data;
  const error = new Error("The dashboard API returned an unexpected response.");
  error.code = "BAD_RESPONSE";
  throw error;
};

/** A request cancelled on purpose (logout, page left) - nothing to tell the user. */
const isCancelled = (error) =>
  Boolean(
    error?.__CANCEL__ ||
    error?.name === "CanceledError" ||
    error?.name === "AbortError" ||
    error?.code === "ERR_CANCELED",
  );

/** { default, views: [{ value, label }] } */
export const fetchDashboardViews = () => apiClient.get(`${BASE}/views/`, OWN_ERRORS).then(unwrap);

/** { as_of, view, me, executives, jobs } */
export const fetchDashboardJobs = (view) =>
  apiClient.get(`${BASE}/jobs/`, { ...OWN_ERRORS, params: { view } }).then(unwrap);

/** Drafts table "Delete": the existing Sales Input delete. */
export const deleteDraft = (id) => apiClient.delete(`/liner/sales-input/${id}/`, OWN_ERRORS);

/** The API's own message, unless the body is an HTML error page or empty. */
const apiMessage = (error) => {
  const data = error?.response?.data;
  const text = [data?.message, data?.detail, data?.error].find((m) => typeof m === "string" && m.trim());
  return text && !text.trim().startsWith("<") ? text.trim() : null;
};

/**
 * What to tell the user about a failed dashboard call.
 * { auth: true } for 401 (the caller sends the user to login, as apiClient does elsewhere),
 * { cancelled: true } for a request cancelled on purpose,
 * otherwise { title, text, retry } - retry false when trying again cannot help.
 */
export const describeDashboardError = (error) => {
  const status = error?.response?.status;
  const message = apiMessage(error);

  if (isCancelled(error)) return { cancelled: true };
  if (status === 401) return { auth: true };
  if (status === 403)
    return {
      title: "Access restricted",
      text: message || "You don't have access to this dashboard view.",
      retry: false,
    };
  if (status === 404)
    return {
      title: "Dashboard service not available",
      text: "This server does not have the DMS Dashboard API yet. Please contact the support team.",
      retry: true,
    };
  if (status === 400)
    return { title: "Invalid request", text: message || "The dashboard request was not valid.", retry: false };
  if (status === 429) return { title: "Too many requests", text: "Please wait a moment and try again.", retry: true };
  if (status >= 500)
    return {
      title: "Server error",
      text: message || "The server could not load the dashboard. Please try again shortly.",
      retry: true,
    };
  if (error?.code === "BAD_RESPONSE")
    return {
      title: "Unexpected response",
      text: "The server's reply was not dashboard data. Please try again, or contact the support team.",
      retry: true,
    };
  if (error?.code === "ECONNABORTED" || error?.code === "ETIMEDOUT")
    return { title: "Request timed out", text: "The server took too long to respond. Please try again.", retry: true };
  if (error?.code === "ERR_NETWORK" || !error?.response)
    return { title: "Network error", text: "Could not reach the server. Check your connection.", retry: true };
  return { title: "Something went wrong", text: message || "The dashboard could not be loaded.", retry: true };
};

/** apiClient's own 401 behaviour: back to login, returning here afterwards. */
export const goToLogin = () => {
  window.location.href = `/login?redirect=${window.location.pathname}${window.location.search}`;
};
