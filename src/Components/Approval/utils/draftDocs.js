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

const jobTypeOf = (job) => String(job?.job_type || "").replace(/[_-]/g, " ").trim().toUpperCase();

/** FORWARDING / LINER: the job types with a CNF flow, so with an ED shared by CS and CNF. */
const hasCnfEd = (job) => ["FORWARDING", "LINER"].includes(jobTypeOf(job));

/**
 * A document CS may delete while the job is rejected back to CS (backend delete_document):
 * CS's own documents; on FORWARDING / LINER also the ED (shared by CS and CNF); on
 * FORWARDING / LINER / CROSS TRADE a general Attachment this user uploaded.
 */
export const isCsRejectionDeletable = (job, doc, user) => {
  if (isCsOwnedDoc(doc?.doc_type)) return true;
  if (!usesDraftUploads(job)) return false;
  const key = docKey(doc?.doc_type);
  if (key === "ED") return hasCnfEd(job);
  return key === "ATTACHMENT" && user?.id != null && doc?.uploaded_by_user === user.id;
};

/** savedDocIdSet, minus what CS may delete while the job is rejected back to CS. */
export const lockedDocIdSet = (job, user) => {
  const locked = savedDocIdSet(job?.documents);
  if (!isRejectedBackToCs(job)) return locked;
  (job?.documents || []).forEach((d) => { if (isCsRejectionDeletable(job, d, user)) locked.delete(d.id); });
  return locked;
};

/** FORWARDING / LINER rejected back to CS: the ED may be deleted by any CS member, not only its uploader. */
export const edOpenToCsOnRejection = (job) => hasCnfEd(job) && isRejectedBackToCs(job);
