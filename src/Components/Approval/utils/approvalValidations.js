 
export const validateApprovalAction = (values, ctx) => {
  const {
    stage,
    isCS,
    isCNF,
    isForwarding,
    isLiner,
    needsLpoInvoice,
    releaseOrderFiles,
    lpoFiles,
    invoiceFiles,
    haulageCostFiles,
    haulierNoteFiles,
    loadListFiles,
  
    isCrossTrade = false,
    isReleaseOrderRequired = true,
  } = ctx;

   
  if (stage === "2" && isCS) {
    const missing = [];
    if (!values.afsys_job_no)       missing.push("AFSYS Job No.");
    if (!values.booking_vessel)     missing.push("Booking Vessel");
    if (!values.booking_voyage)     missing.push("Booking Voyage");
    if (!values.vessel_eta && !isCrossTrade) missing.push("Vessel ETA Date"); // optional on Cross Trade
    if (!values.vsl_initial_eta)    missing.push("Initial ETA");
    // ETD, Load List Cut-Off and SI Cut-Off are optional.
    if (!values.booking_ref_no)     missing.push("Booking Reference No./ BL No.");
    // Cross Trade and Liner answer Release Order Yes/No on this stage; No means no upload is needed.
    if (!releaseOrderFiles.length && !((isCrossTrade || isLiner) && !isReleaseOrderRequired)) missing.push("Release Order");
    if (missing.length) {
      return `Please fill/upload required fields: ${missing.join(", ")}`;
    }
  }

  // ── LPO / Invoice requirement ──────────────────────────────────────────────
  if (needsLpoInvoice && isCS) {
    const missing = [];
    if (!lpoFiles.length)     missing.push("LPO");
    if (!invoiceFiles.length) missing.push("Invoice");
    if (!values.cs_hod && !isCrossTrade && !isLiner) missing.push("CS HOD"); // optional on Cross Trade / Liner
    if (missing.length) {
      return `Required at this stage: ${missing.join(", ")}`;
    }
  } else if (needsLpoInvoice && (!lpoFiles.length || !invoiceFiles.length)) {
    return "LPO and Invoice are required for Stage 4 and Stage 5";
  }

  // ── Forwarding-specific validations ───────────────────────────────────────
  if (isForwarding) {
    if (stage === "3" && !values.afsys_job_no) {
      return "AFSYS Job No. is required for Stage 3";
    }
    if (stage === "3" && isCNF) {
      const missing = [];
      if (!haulierNoteFiles.length) missing.push("Haulier Note");
      if (!loadListFiles.length)    missing.push("Load List");
      if (missing.length) {
        return `Please upload required CNF documents: ${missing.join(", ")}`;
      }
    }
    if (stage === "4" && isCNF) {
      const missing = [];
      if (!haulierNoteFiles.length) missing.push("Haulier Note");
      if (!loadListFiles.length)    missing.push("Load List");
      if (missing.length) {
        return `Please upload required CNF documents: ${missing.join(", ")}`;
      }
    }
    return null;
  }

  // ── Liner-specific validations ─────────────────────────────────────────────
  if (isLiner) {
    if (stage === "3" && !values.afsys_job_no) {
      return "AFSYS Job No. is required for Stage 3";
    }
    return null;
  }

  // ── Generic (all other job types) ─────────────────────────────────────────
  if (stage === "3" && !values.afsys_job_no) {
    return "AFSYS Job No. is required";
  }

  return null;
};
