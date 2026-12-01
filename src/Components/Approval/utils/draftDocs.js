// Draft uploads (Forwarding / Liner / Cross Trade).
//
// The backend marks a file `is_saved: false` from upload until its uploader presses Save or
// Submit / Approve. Only the uploader ever receives their own drafts - nobody else sees them -
// so a file with `is_saved === false` here is always this user's draft: it keeps its Delete
// icon. Every saved file is locked. Works the same in any browser or tab.

const DRAFT_JOB_TYPES = ["FORWARDING", "LINER", "CROSS TRADE"];

/** Job types whose uploads start as drafts. */
export const usesDraftUploads = (job) =>
  DRAFT_JOB_TYPES.includes(String(job?.job_type || "").replace(/[_-]/g, " ").trim().toUpperCase());

/** Ids of the job's saved files (everything except this user's own drafts). */
export const savedDocIdSet = (documents) =>
  new Set((documents || []).filter((d) => d?.id != null && d.is_saved !== false).map((d) => d.id));

// Rejected back to CS (CS HOD or Accounts rejected the job): until CS submits again, any CS
// member may delete CS's own saved documents to replace them. Mirrors the backend's
// rejected_back_to_cs in liner/views.py.
const REJECTED_TO_CS_STATUSES = ["CSHOD-REJECTED", "ACCOUNTS-REJECTED"];

export const isRejectedBackToCs = (job) =>
  usesDraftUploads(job) && REJECTED_TO_CS_STATUSES.includes(String(job?.status || "").toUpperCase());

// CS's documents (backend CS_ONLY), compared on letters/digits only like the backend.
const CS_OWNED_DOC_KEYS = new Set([
  "PREALERT", "HCS", "HBL", "LPO", "INVOICE", "RELEASEORDER", "BOC",
  "AGENTDEBITCREDITNOTE", "AGENTDEBITCREDIT", "AGENTDCNOTE",
]);
const docKey = (docType) => String(docType || "").replace(/[^a-z0-9]/gi, "").toUpperCase();

export const isCsOwnedDoc = (docType) => CS_OWNED_DOC_KEYS.has(docKey(docType));

/** savedDocIdSet, minus CS's own documents while the job is rejected back to CS. */
export const lockedDocIdSet = (job) => {
  const locked = savedDocIdSet(job?.documents);
  if (!isRejectedBackToCs(job)) return locked;
  (job?.documents || []).forEach((d) => { if (isCsOwnedDoc(d?.doc_type)) locked.delete(d.id); });
  return locked;
};
