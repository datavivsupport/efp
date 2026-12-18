
export const normalizeBoolean = (val, initial) => {
  const parse = (v) => {
    if (v === true  || v === "true"  || v === "Yes" || v === "yes") return true;
    if (v === false || v === "false" || v === "No"  || v === "no")  return false;
    return null;
  };
  const parsed = parse(val);
  if (parsed !== null) return parsed;
  return parse(initial) === true;
};

/**
 * Liner / Cross Trade Yes/No switches are saved only by Save / Submit / Verify & Confirm, while an
 * upload is saved at once. A slot that already holds files therefore opens on Yes, so a page refresh
 * before saving can't flip it back to No (which would also close the slot and hide its Delete icon).
 * @param fileLists     partitionDocuments() result
 * @param switchToFiles { switchFieldName: fileListKey }
 * @returns             { switchFieldName: true } for every slot that has files
 */
export const yesWhereFilesExist = (fileLists, switchToFiles) =>
  Object.fromEntries(
    Object.entries(switchToFiles)
      .filter(([, filesKey]) => fileLists?.[filesKey]?.length > 0)
      .map(([field]) => [field, true])
  );

/**
 * Liner: the Release Order Yes/No is one answer shared by CS and CNF. It is sent only when changed on
 * this page, so a page left open never overwrites the other team's newer answer (undefined is dropped
 * from the request).
 */
export const releaseOrderAnswer = (saved, answer) => ({
  is_release_order_required: normalizeBoolean(saved) !== answer ? answer : undefined,
});

// Liner: switched to Yes on this page with no file. Saved like that, it would block CS's later submit.
export const releaseOrderFileMissing = (saved, answer, files) =>
  answer && !normalizeBoolean(saved) && !files?.length;
export const RELEASE_ORDER_FILE_MISSING = "Please upload the Release Order or choose No.";

// Whether CNF takes part in the job. The backend sends `cnf_involved`: Forwarding has CNF with or
// without Transportation (older Forwarding jobs without Transportation excepted); Liner only with
// Transportation. Falls back to the Transportation tick when the field is missing.
export const isCnfInvolved = (job) =>
  job?.cnf_involved != null ? !!job.cnf_involved : normalizeBoolean(job?.transportation);
