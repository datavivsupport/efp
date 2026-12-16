/**
 * While a job page is open view-only (ViewOnlyPage), no change to a job may leave the browser.
 * The page's controls are already disabled; this is the backstop, checked by apiClient for every
 * request. Reading, logging out and everything outside /liner/sales-input/ go through.
 */
let openPages = 0;

export const enterViewOnly = () => {
  openPages += 1;
  return () => {
    openPages -= 1;
  };
};

/** A job page is open view-only right now (nothing on it can be changed). */
export const isViewOnlyOpen = () => openPages > 0;

export const isBlockedByViewOnly =({ method = "get", url = "" }) =>
  openPages > 0 && method.toLowerCase() !== "get" && url.startsWith("/liner/sales-input/");
