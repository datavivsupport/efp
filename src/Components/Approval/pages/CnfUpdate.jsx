import React, { useState, useRef, useEffect, useMemo, createContext, useContext } from "react";
import { useNavigate, useParams } from "react-router";
import {
  Card, Row, Col, Typography, Tag, Table, Button,
  Input, InputNumber, Space, Spin, Modal, message, Form, Upload, Checkbox, DatePicker, Select
} from "antd";
import { Icon } from "@iconify/react";
import {
  EyeOutlined,
  UploadOutlined, DeleteOutlined, PlusOutlined
} from "@ant-design/icons";
import dayjs from "../../../dayjs-config";
import ProtectedApprovalRoute from "../ProtectedApprovalRoute";
import MultiFileViewer from "../../Viewer/MultiFileViewer";
import ScrollSafeTooltip, { RemarksCell } from "../../ScrollSafeTooltip";
import apiClient from "../../../api/apiclient";
import { uploadErrorMessage } from "../../../api/uploadError";
import { deleteDocument } from "../../../utils/documentApi";
import { mapJobToFormValues, partitionDocuments } from "../utils/formMapper";
import { computeUserRoles } from "../utils/roleUtils";
import { isCnfSubmitted, isWorkflowCompleted, isJobRejected, isCrossTradeJob } from "../utils/jobContextUtils";
import { canCNFEditPlacement } from "../utils/sectionLocks";
import { confirmAction, confirmLeave } from "../utils/confirmAction";
import { isWithinUploadLimit } from "../utils/fileSizeLimit";
import { savedDocIdSet } from "../utils/draftDocs";
import { buildCommonPayload, buildTransportationRows } from "../utils/payloadBuilders";
import { createRemark, canDeleteRemark } from "../utils/remarksUtils";
import { isCnfInvolved, normalizeBoolean, yesWhereFilesExist, releaseOrderAnswer, releaseOrderFileMissing, RELEASE_ORDER_FILE_MISSING } from "../utils/formUtils";
import { ACTING_ROLES, withActingRole } from "../utils/actingRole";
import { DocSlot, RequirementSwitch } from "../components/CrossTrade/CrossTradeDocuments";
import RejectionReasonBox from "../components/Common/RejectionReasonBox";
import UploadButtonWithLimit from "../components/Common/UploadButtonWithLimit";
import EquipmentTypeSelect from "../../SalesInput/EquipmentType";
import CategorySelect from "../../SalesInput/Category";
import Styles from "../Approval.module.css";

const { TextArea } = Input;

const STATUS_COLOR = { 
  Submitted: "processing", 
  SUBMITTED: "processing",
  Draft: "default", 
  draft: "default",
  Approved: "success",
  APPROVED: "success",
  Rejected: "error",
  REJECTED: "error"
};

 
const CNF_POST_CS_HOD_STAGES = ["6", "7"];

/* ── Collapsible Card Header ── */
const CardHeader = ({ icon, title, open, onToggle }) => (
  <div
    onClick={onToggle}
    style={{ cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}
  >
    <Space align="center">
      <div className={Styles.mainhead}><Icon icon={icon} width="18" height="18" /></div>
      <Typography.Title level={5} style={{ margin: 0 }}>{title}</Typography.Title>
    </Space>
    <span style={{ fontSize: 22, color: "#626161" }}>
      <Icon icon={open ? "grommet-icons:form-up" : "grommet-icons:form-down"} />
    </span>
  </div>
);

/* ── File chip list for uploads ── */
const FileChipList = ({ files, color = "blue", onRemove, onPreview, onRemarkChange, disabled, user, isAdmin, deleteLocked = false, savedDocIds }) => (
  <div style={{ marginTop: 8 }}>
    {files.map((file, i) => {
      const isPending = !!file.pending;
      const isOwner = file.uploaded_by_user === user?.id || !file.id;
      const canEditFile = !disabled && (isAdmin || isOwner || isPending);
      return (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px', padding: '8px', border: `1px solid ${isPending ? '#faad14' : '#f0f0f0'}`, borderRadius: '4px', backgroundColor: isPending ? '#fffbe6' : '#fafafa' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: "flex", alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              <Icon icon="famicons:document-attach" style={{ color: isPending ? '#faad14' : '#747474', flexShrink: 0 }} />
              <Typography.Text style={{ whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{file.name || file.file_name}</Typography.Text>
              {isPending
                ? <Tag color="warning" style={{ fontSize: 10, margin: 0 }}>uploading...</Tag>
                : file.uploaded_by_user_name && (
                  <Typography.Text style={{ fontSize: '12px', fontWeight: 500, color: '#4b5563', marginLeft: 4, minWidth: 0, whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>({file.uploaded_by_user_name})</Typography.Text>
                )
              }
            </div>
            <Space>
              {!isPending && <ScrollSafeTooltip title="Preview"><Button icon={<EyeOutlined />} type="link" size="small" disabled={false} data-preview onClick={() => onPreview(i)} /></ScrollSafeTooltip>}
              {canEditFile && (!deleteLocked || isPending || (savedDocIds && !savedDocIds.has(file.id))) && <ScrollSafeTooltip title="Delete"><Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => onRemove(i)} /></ScrollSafeTooltip>}
            </Space>
          </div>
          {canEditFile ? (
            <TextArea size="large" placeholder="Remarks..." value={file.remarks || ""} onChange={(e) => onRemarkChange(i, e.target.value)} autoSize={{ minRows: 1 }} style={{ fontSize: '12px', marginTop: '2px', padding: "7px", whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}   className={Styles.remarkInput}/>
          ) : (
            file.remarks && <Typography.Text type="secondary" italic style={{ fontSize: '10px', paddingLeft: '4px', whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}   className={Styles.remarkInput}>{file.remarks}</Typography.Text>
          )}
        </div>
      );
    })}
  </div>
);

 
// Liner / Forwarding job without Transportation: CNF has no role, so every upload slot on the page is closed
const CnfNoRoleContext = createContext(false);
// Liner / Forwarding, CNF user: while Save is disabled for the stage, every upload slot on the page is closed too
const CnfUploadLockedContext = createContext(false);

const DocUploadField = ({ label, files, setFiles, color = "purple", onPreview, salesInputId, docType, category, user, isAdmin, disabled: disabledProp = false, restrictionMessage = null, deleteLocked = false, savedDocIds }) => {
  const debounceTimerField = useRef(null);
  const pendingCountRef = useRef(0);
  const cnfNoRole = useContext(CnfNoRoleContext);
  const cnfUploadLocked = useContext(CnfUploadLockedContext);
  const disabled = disabledProp || cnfNoRole || cnfUploadLocked;

  const handleBeforeUpload = async (file) => {
    if (disabled) return false;
    if (restrictionMessage) { message.error(restrictionMessage); return false; }
    if (!isWithinUploadLimit(file)) return false;
    if (files.length + pendingCountRef.current >= 20) {
      message.warning("Maximum 20 files allowed per section.");
      return false;
    }
    pendingCountRef.current += 1;
    const tempId = `temp_${Date.now()}_${Math.random()}`;
    setFiles((prev) => [...prev, {
      pending: true,
      _tempId: tempId,
      name: file.name,
      file_name: file.name,
      doc_type: docType,
      category,
      remarks: "",
      uploaded_by_user: user?.id,
      uploaded_by_user_name: user?.get_full_name || user?.first_name || "Me",
    }]);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("doc_type", docType);
      formData.append("category", category);
      const res = await apiClient.post(`/liner/sales-input/${salesInputId}/upload-document/`, formData, { headers: { "Content-Type": "multipart/form-data" } });
      if (res.data.status === "success") {
        const d = res.data.data;
        setFiles((prev) => prev.map((f) => f._tempId === tempId ? {
          id: d.id, name: d.file_name, file_name: d.file_name,
          url: d.file_url, file_url: d.file_url,
          doc_type: docType, category, remarks: "",
          uploaded_by_user: user?.id,
          uploaded_by_user_name: d.uploaded_by_user_name || "Me",
        } : f));
        // Liner fields: keep it deletable across a page refresh until Save / Submit / Approve
        message.success(res.data.message || `${file.name} uploaded successfully`);
      } else {
        setFiles((prev) => prev.filter((f) => f._tempId !== tempId));
        message.error(`Upload failed: ${res.data.message || `${file.name} was rejected by the server.`}`);
      }
    } catch (err) {
      setFiles((prev) => prev.filter((f) => f._tempId !== tempId));
      message.error(uploadErrorMessage(err));
    } finally {
      pendingCountRef.current -= 1;
    }
    return false;
  };

  const handleRemarkChange = (index, value) => {
    if (!files?.[index]) return;
    const file = files[index];
    // For pending files just update state; for uploaded files also debounce-sync
    setFiles((prev) => prev.map((f, j) => (j === index ? { ...f, remarks: value } : f)));
    if (salesInputId && file.id && !file.pending) {
      if (debounceTimerField.current) clearTimeout(debounceTimerField.current);
      debounceTimerField.current = setTimeout(async () => {
        try { await apiClient.patch(`/liner/sales-input/${salesInputId}/update-document-remarks/`, { doc_id: file.id, remarks: value }); } catch (err) { console.error("Failed to sync remarks:", err); }
      }, 800);
    }
  };

  return (
    <div>
      <UploadButtonWithLimit disabled={disabled}>
        <Upload multiple showUploadList={false} beforeUpload={handleBeforeUpload} disabled={disabled}>
          <Button size="small" icon={<UploadOutlined />} style={{ fontSize: 12 }} disabled={disabled}>{files.length === 0 ? `Upload ${label}` : "Add More"}</Button>
        </Upload>
      </UploadButtonWithLimit>
      {disabled && restrictionMessage && <Typography.Text type="secondary" style={{ display: "block", marginTop: 4, fontSize: 12 }}>{restrictionMessage}</Typography.Text>}
      {files.length > 0 && (
        <FileChipList
          files={files}
          color={color}
          onRemove={(i) => {
            const f = files[i];
            if (!f) return;
            if (disabled && cnfNoRole) return;
            if (deleteLocked && f.id && !f.pending && (!savedDocIds || savedDocIds.has(f.id))) return;
            if (f?.id && !f.pending) {
              const prev = files;
              Modal.confirm({
                title: "Delete attachment?",
                content: "Are you sure you want to delete this attachment? This action cannot be undone.",
                okText: "Delete",
                okType: "danger",
                onOk: async () => {
                  setFiles((p) => p.filter((ff) => ff.id !== f.id));
                  try {
                    await deleteDocument(salesInputId, f.id);
                    message.success("Attachment deleted");
                  } catch (err) {
                    setFiles(prev);
                    message.error(err.response?.data?.message || "Failed to delete attachment");
                  }
                }
              });
            } else {
              setFiles((p) => p.filter((_, j) => j !== i));
            }
          }}
          onPreview={(i) => onPreview(files, i)}
          onRemarkChange={handleRemarkChange}
          disabled={disabled}
          user={user}
          isAdmin={isAdmin}
          deleteLocked={deleteLocked}
          savedDocIds={savedDocIds}
        />
      )}
    </div>
  );
};

/* ── main page ── */
const CnfUpdatePage = ({ jobData: initialJob, user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form] = Form.useForm();

  const currentStage = String(initialJob?.current_stage || "2");
  const isStage3     = currentStage === "3";
  const isStage2or3  = currentStage === "2" || currentStage === "3";
  const isForwarding = initialJob?.job_type === "FORWARDING";
  const isLiner       = initialJob?.job_type === "LINER";
  const hblLabel = isCrossTradeJob(initialJob) ? "BL" : "HBL"; // Cross Trade calls the HBL "BL" (display only; doc_type stays "HBL")
  // A completed Liner job (stage 9) has nothing left to reject — CNF keeps only Save / Cancel
  const isLinerCompleted = isLiner && (currentStage === "9" || isWorkflowCompleted(initialJob));
  const isAdmin     = user?.is_superuser || user?.roles?.some(r => r.name === "admin");
  // const isCNF        = user?.roles?.some(r => r.name?.toLowerCase().includes("cnf"));
  const { isCNF } = computeUserRoles(user);
 
  // Liner / Forwarding: when Sales did not select Transportation, CNF has no role on the job — page is view-only
  // (matches the backend's forwarding_without_cnf rule)
  // Forwarding job closed (Sales HOD rejected / Sales Executive closed it): view only, no buttons at all
  const forwardingClosed = isForwarding && !isAdmin && initialJob?.status === "REJECTED-CLOSED";
  // Liner / Forwarding completed (stage 9): view only - no uploads, only Cancel (the backend refuses uploads too)
  const jobCompleted = (isLiner || isForwarding) && currentStage === "9";
  const cnfNoRole = ((isLiner || isForwarding) && !isAdmin && !isCnfInvolved(initialJob)) || forwardingClosed || jobCompleted;

  // Forwarding: CNF sees only the services ticked at job creation (HBL, HCS, Documentation, Transportation).
  // Hidden with display:none so the saved value stays on the form; admins still see all four.
  const SERVICE_FLAGS = ["hbl", "fac", "documentation", "transportation"];
  const hideUnselectedService = (flag) => isForwarding && !isAdmin && !normalizeBoolean(initialJob?.[flag]);
  const noServiceSelected = SERVICE_FLAGS.every(hideUnselectedService);
  const hiddenServiceStyle = (flag) => (hideUnselectedService(flag) ? { display: "none" } : undefined);

  const canSubmitStage2   = currentStage === "2" && !!initialJob?.is_hod_approved;


  const cnfAlreadySubmitted =
    canSubmitStage2 && isCNF && !isAdmin && !!initialJob?.is_cnf_loadlist_uploaded;

  // Once CNF has approved, the action buttons go and only Save/Cancel remain.
  const showSubmitAction  = (isStage3 || canSubmitStage2) && !cnfAlreadySubmitted;

  const canUpdateTransportation = isAdmin;

  // One call, two uses: CNF's mandatory documents lock at the same moment Save does.
  const cnfHasSubmitted = isCnfSubmitted(initialJob);

  // Once CNF has submitted, its mandatory documents (Haulier Note, Load List) stay.
  const mandatoryDocsLocked = cnfHasSubmitted;
  // Liner / Forwarding: files already on the job are locked - mandatory or not; anything uploaded since this
  // user's last Save/Submit/Approve stays deletable until then (same as CsDocuments)
  // (files uploaded but not yet saved stay out of the set, so a page refresh doesn't lock them)
  const saveLockedDocs = isLiner || isForwarding;
  // Saved files (backend is_saved); this user's own drafts are left out, so they stay deletable.
  const [savedDocIds] = useState(() => savedDocIdSet(initialJob?.documents));

  // Placement Details is CNF's to edit for as long as the job is still sitting
  // with them — including at stage 2 before Sales HOD approves — right up to
  // the submit/approve that hands it on. See sectionLocks.js.
  // Liner: CNF also works the job in save-only mode at stage 2 before Sales HOD approval,
  // so placement stays editable there too until CNF submits.
  const canEditPlacement = canCNFEditPlacement({
    isAdmin, isCNF, currentStage, isTerminal: false, jobData: initialJob,
  });

  // Liner: Load List is CNF's own Yes/No (defaults to Yes). Optional either way — it never gates Submit.
  const loadListToggle = normalizeBoolean(Form.useWatch("is_load_list_required", form), initialJob?.is_load_list_required ?? true);
  // Liner: Haulier Note gets the same Yes/No (defaults to Yes); No closes the upload. Never gates Submit.
  const haulierNoteToggle = normalizeBoolean(Form.useWatch("is_haulier_note_required", form), initialJob?.is_haulier_note_required ?? true);
  // Liner: Release Order Yes/No is shared with CS - either team may change it (see releaseOrderAnswer).
  const savedRO = initialJob?.is_release_order_required;
  const roToggle = normalizeBoolean(Form.useWatch("is_release_order_required", form), savedRO);
  // Liner: ED Yes/No — null means not yet selected; upload is hidden until a selection is made.
  const edRaw = Form.useWatch("ed_selection", form);
  const edToggle = typeof edRaw === "boolean" ? edRaw : initialJob?.ed_selection === "YES";
  // Unchanged for admins; CNF may change only Date/Time, Pickup/Delivery and
  // Remarks, which go out with the Submit/Approve payload and with Save.
  const placementLocked = !canUpdateTransportation && !canEditPlacement;

  const [loading, setLoading]                   = useState(false);
  // Set the moment the approve POST succeeds, so Save goes dead during the 1.5s
  // the page waits before navigating away.
  const [hasApproved, setHasApproved]           = useState(false);
  const [open, setOpen] = useState({
    export: true,
    container: true,
    otherDetails: true,
    placement: true,
    booking: true,
    documentation: true,
    attachments: true,
    approvalStatus: true,
  });

  const [releaseOrderFiles, setReleaseOrderFiles] = useState([]);
  const [bocFiles, setBocFiles]                   = useState([]);
  const [haulageCostFiles, setHaulageCostFiles]   = useState([]);
  const [haulierNoteFiles, setHaulierNoteFiles]   = useState([]);
  const [loadListFiles, setLoadListFiles]         = useState([]);
  const [lpoFiles, setLpoFiles]                   = useState([]);
  const [invoiceFiles, setInvoiceFiles]           = useState([]);
  const [hcsFiles, setHcsFiles]                   = useState([]);
  const [croFiles, setCroFiles]                   = useState([]);
  const [edFiles, setEdFiles]                     = useState([]);
  const [hblFiles, setHblFiles]                   = useState([]);
  const [preAlertFiles, setPreAlertFiles]         = useState([]);
  const [bankSlips, setBankSlips]                 = useState([]);
  const [attachments, setAttachments]             = useState([]);
  const [executiveDocuments, setExecutiveDocuments] = useState([]);
  const [salesExecutiveFiles, setSalesExecutiveFiles] = useState([]);
  const [remarks, setRemarks]                   = useState([]);
  const [newRemark, setNewRemark]               = useState("");
  const [otherCharges, setOtherCharges]         = useState([]);
  const [otherChargesRemarks, setOtherChargesRemarks] = useState("");
  const otherChargesDisplay = otherCharges.length > 0
    ? otherCharges.join(", ")
    : otherChargesRemarks || "";

  const [previewVisible, setPreviewVisible]     = useState(false);
  const [previewUrls, setPreviewUrls]           = useState([]);
  const [previewIndex, setPreviewIndex]         = useState(0);
  
  const [rejectionModalVisible, setRejectionModalVisible] = useState(false);
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [rejectionLoading, setRejectionLoading] = useState(false);
  
  const throttle = useRef(false);

  // Keep backend order as-is
  const history = initialJob?.approval_history || [];
  const ad = initialJob?.approval_details || {};
  const executiveDocs = useMemo(
    () =>
      (initialJob?.documents || [])
        .filter((d) => d.doc_type?.toLowerCase() === "sales executive")
        .sort((a, b) => {
          const aId = Number(a?.id);
          const bId = Number(b?.id);
          if (Number.isFinite(aId) && Number.isFinite(bId)) return aId - bId;
          if (Number.isFinite(aId)) return -1;
          if (Number.isFinite(bId)) return 1;
          return 0;
        }),
    [initialJob?.documents, initialJob?.name_of_executive]
  );

  const toggle = (key) => setOpen((p) => ({ ...p, [key]: !p[key] }));

  /* Pre-fill documents from existing job data */
  useEffect(() => {
    if (!initialJob) return;
    form.setFieldsValue(mapJobToFormValues(initialJob));
    // The switch needs a real boolean; a Liner job that never answered it starts on Yes.
    if (isLiner) form.setFieldsValue({
      is_load_list_required: normalizeBoolean(initialJob.is_load_list_required, true),
      is_haulier_note_required: normalizeBoolean(initialJob.is_haulier_note_required, true),
      ed_selection: initialJob.ed_selection === "YES",
      is_release_order_required: normalizeBoolean(initialJob.is_release_order_required),
    });

    if (initialJob.documents) {
      const docs = partitionDocuments(initialJob.documents, initialJob.name_of_executive);
      setReleaseOrderFiles(docs.releaseOrderFiles);
      setBocFiles(docs.bocFiles);
      setHaulageCostFiles(docs.haulageCostFiles);
      setHaulierNoteFiles(docs.haulierNoteFiles);
      setLoadListFiles(docs.loadListFiles);
      setLpoFiles(docs.lpoFiles);
      setInvoiceFiles(docs.invoiceFiles);
      setHcsFiles(docs.hcsFiles);
      setCroFiles(docs.croFiles);
      setEdFiles(docs.edFiles);
      setHblFiles(docs.hblFiles);
      setPreAlertFiles(docs.preAlertFiles);
      setBankSlips(docs.bankSlips);
      setAttachments(docs.attachments);
      setExecutiveDocuments(docs.executiveDocuments || []);
      setSalesExecutiveFiles(docs.salesExecutiveFiles || []);
      // Liner: a Yes/No slot that already has files opens on Yes (see yesWhereFilesExist)
      if (isLiner) form.setFieldsValue(yesWhereFilesExist(docs, {
        is_haulier_note_required: "haulierNoteFiles",
        is_load_list_required: "loadListFiles",
        is_release_order_required: "releaseOrderFiles",
        ed_selection: "edFiles",
      }));
    }

    // Try to get other_charges from approval_details, then fall back to ad.other_charges or empty array
    const charges = initialJob.approval_details?.other_charges || ad?.other_charges || [];
    setOtherCharges(charges);
    setOtherChargesRemarks(initialJob.approval_details?.other_charges_remarks || ad?.other_charges_remarks || "");
    setRemarks(initialJob.general_remarks || []);
    
    form.setFieldsValue({
      cnf_remarks: ad.cnf_remarks,
      haulier_code: initialJob.haulier_code,
      booking_remarks: ad.booking_remarks,
      afsys_job_no: ad.afsys_job_no,
      booking_vessel: ad.booking_vessel,
      booking_voyage: ad.booking_voyage,
      booking_ref_no: ad.booking_ref_no,
      other_charges_remarks: ad.other_charges_remarks || "",
      vessel_eta: ad.vessel_eta ? dayjs(ad.vessel_eta) : null,
      ll_cut_off_datetime: ad.ll_cut_off_datetime ? dayjs(ad.ll_cut_off_datetime).tz("Asia/Dubai") : null,
      si_cut_off_date: (() => {
        const d = ad.si_cut_off_date;
        const t = ad.si_cut_off_time;
        if (!d) return null;
        return t ? dayjs.tz(`${d} ${t}`, "Asia/Dubai") : dayjs.tz(d, "Asia/Dubai");
      })(),
    });
  }, [initialJob, form, ad, isLiner]);

  const openPreview = (filesArray, idx) => {
    const filesWithMime = filesArray.map((file) => {
      let mimeType = file.mimeType || file.type;
      if (!mimeType) {
        const ext = (file.url || file.file_url || "").split(".").pop()?.toLowerCase();
        if (ext === "pdf") mimeType = "application/pdf";
        else if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext))
          mimeType = `image/${ext === "jpg" ? "jpeg" : ext}`;
        else mimeType = "other";
      }
      return { ...file, mimeType };
    });
    if (!filesWithMime.length) return;
    setPreviewUrls(filesWithMime);
    setPreviewIndex(Math.max(0, Math.min(idx, filesWithMime.length - 1)));
    setPreviewVisible(true);
  };

  /* ── Upload all pending (queued) files before save/approve/reject ── */
  const hasPendingFiles = () => {
    return [
      releaseOrderFiles, bocFiles, haulageCostFiles, loadListFiles,
      lpoFiles, invoiceFiles, hcsFiles, croFiles, edFiles,
      haulierNoteFiles, preAlertFiles, bankSlips, attachments, hblFiles,
    ].some(arr => arr.some(f => f.pending));
  };
  const isDocumentUploading = hasPendingFiles();

  // LINER: the Haulier Cost Sheet is the one document handleAction enforces —
  // mandatory and locked until Sales HOD approval. Load List is Yes/No (optional)
  // and no longer gates Submit.
  // Forwarding (and any other type still on this page): unchanged — Haulier Note
  // + Load List remain the two documents handleAction enforces.
  const hasRequiredDocs = isLiner
    ? haulageCostFiles.length > 0
    : haulierNoteFiles.length > 0 && loadListFiles.length > 0;

  // Save stays live while the job still sits with CNF — a document upload is not
  // required, editing Placement Details or the remarks is enough. Only the approve
  // POST hands the job on, and from then Save is dead. Admins keep the full PATCH
  // at every stage.
  //
  // The exception is CNF's second pass. Once the CS HOD approves, the job either parks
  // at stage 6 (Accounts holds it for the payment slip) or skips to stage 7 when no
  // payment is due; on both, CNF is still expected to file its optional documents —
  // Haulage Cost Sheet, ED — so Save has to stay live. Both commit through
  // save-documents, which leaves the stage alone anywhere but 7.
  const canSave =
    !hasApproved &&
    (canUpdateTransportation ||
      CNF_POST_CS_HOD_STAGES.includes(currentStage) ||
      !cnfHasSubmitted);

  // Same condition as the Save button's stage lock (without the transient uploading/loading flags):
  // when CNF cannot Save on a Liner / Forwarding job, it cannot upload, edit remarks or change the Required? switches either.
  const cnfUploadLocked = (isForwarding || isLiner) && isCNF && !isAdmin && !(canSave || canEditPlacement);

  const uploadAllPending = async () => {
    const uploadOne = async (file) => {
      const formData = new FormData();
      formData.append("file", file._localFile);
      formData.append("doc_type", file.doc_type);
      formData.append("category", file.category);
      const res = await apiClient.post(`/liner/sales-input/${id}/upload-document/`, formData, { headers: { "Content-Type": "multipart/form-data" } });
      if (res.data.status === "success") {
        const d = res.data.data;
        return { id: d.id, name: d.file_name, file_name: d.file_name, url: d.file_url, file_url: d.file_url, doc_type: file.doc_type, category: file.category, remarks: file.remarks || "", uploaded_by_user: user?.id, uploaded_by_user_name: d.uploaded_by_user_name || "Me" };
      }
      throw new Error(res.data.message || "Upload failed");
    };

    const resolve = async (arr) =>
      Promise.all(arr.map((f) => (f.pending ? uploadOne(f) : Promise.resolve(f))));

    const [
      newRO, newBoc, newHaulage, newLL, newLpo, newInv, newHcs,
      newCro, newEd, newHN, newPreAlert, newBankSlips, newAttach, newHbl,
    ] = await Promise.all([
      resolve(releaseOrderFiles), resolve(bocFiles), resolve(haulageCostFiles),
      resolve(loadListFiles),     resolve(lpoFiles),  resolve(invoiceFiles),
      resolve(hcsFiles),          resolve(croFiles),  resolve(edFiles),
      resolve(haulierNoteFiles),  resolve(preAlertFiles), resolve(bankSlips),
      resolve(attachments),       resolve(hblFiles),
    ]);

    // Sync state so chips update
    setReleaseOrderFiles(newRO); setBocFiles(newBoc); setHaulageCostFiles(newHaulage);
    setLoadListFiles(newLL);     setLpoFiles(newLpo); setInvoiceFiles(newInv);
    setHcsFiles(newHcs);         setCroFiles(newCro); setEdFiles(newEd);
    setHaulierNoteFiles(newHN);  setPreAlertFiles(newPreAlert); setBankSlips(newBankSlips);
    setAttachments(newAttach);   setHblFiles(newHbl);

    return {
      releaseOrderFiles: newRO, bocFiles: newBoc, haulageCostFiles: newHaulage,
      loadListFiles: newLL,     lpoFiles: newLpo,  invoiceFiles: newInv,
      hcsFiles: newHcs,         croFiles: newCro,  edFiles: newEd,
      haulierNoteFiles: newHN,  preAlertFiles: newPreAlert, bankSlips: newBankSlips,
      attachments: newAttach,   hblFiles: newHbl,
    };
  };

  // Liner: CNF may change Actual ETA. Sent only when changed (null when cleared), so a page
  // left open does not overwrite a newer date from CS.
  const actualEtaAnswer = (values) => {
    const saved = initialJob?.vsl_latest_eta ? dayjs(initialJob.vsl_latest_eta).format("YYYY-MM-DD") : null;
    const current = values.vsl_latest_eta ? dayjs(values.vsl_latest_eta).format("YYYY-MM-DD") : null;
    return { vsl_latest_eta: current === saved ? undefined : current };
  };

  const handleAction = async (action) => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    // Show rejection modal instead of direct rejection
    if (action === "Rejected") {
      setRejectionRemarks("");
      setRejectionModalVisible(true);
      return;
    }

    if (throttle.current) return;

    // Submitting stages require mandatory docs — same rule hasRequiredDocs enforces on the
    // Submit button: Liner needs the Haulier Cost Sheet, everyone else needs Haulier Note + Load List.
    if (action === "Approved" && showSubmitAction) {
      const missing = [];
      if (isLiner) {
        if (!haulageCostFiles.length) missing.push("Haulier Cost Sheet");
      } else {
        if (!haulierNoteFiles.length) missing.push("Haulier Note");
        if (!loadListFiles.length)    missing.push("Load List");
      }
      if (missing.length) {
        message.error(`Please upload required CNF documents: ${missing.join(", ")}`);
        return;
      }
    }

    if (isLiner && action === "Approved" && releaseOrderFileMissing(savedRO, roToggle, releaseOrderFiles)) {
      message.error(RELEASE_ORDER_FILE_MISSING);
      return;
    }

    throttle.current = true;
    setLoading(true);
    try {
      const values = action === "Rejected" ? form.getFieldsValue() : await form.validateFields();
      const confirmed = await confirmAction("verify", setLoading, {
        title: "Submit & verify this job?",
        okText: "Yes, submit",
      });
      if (!confirmed) return;

      const resolvedDocs = {
            releaseOrderFiles,
            bocFiles,
            haulageCostFiles,
            loadListFiles,
            lpoFiles,
            invoiceFiles,
            hcsFiles,
            croFiles,
            edFiles,
            haulierNoteFiles,
            preAlertFiles,
            bankSlips,
            attachments,
            hblFiles,
            salesExecutiveFiles,
          };
      const payload = {
        ...buildCommonPayload(
          values,
          resolvedDocs,
          { remarks, otherCharges, jobData: initialJob, includeApprovalDetails: true }
        ),
        ...(isLiner && releaseOrderAnswer(savedRO, roToggle)),
        ...(isLiner && actualEtaAnswer(values)),
        // Liner ED Yes/No - buildCommonPayload does not carry it, so without this a Submit
        // left ed_selection unsaved and the page showed No again on reopening. Same as Save.
        ...(isLiner && !mandatoryDocsLocked && { ed_selection: edToggle ? "YES" : "NO" }),
        action,
      };

      const endpoint = action === "Approved"
        ? `/liner/sales-input/${id}/approve/`
        : `/liner/sales-input/${id}/reject/`;

      const res = await apiClient.post(endpoint, withActingRole(payload, ACTING_ROLES.CNF_TEAM));
      if (res.data.status === "success") {
        // The job has left CNF's desk: no more saving from this page.
        setHasApproved(true);
        message.success(res.data.message || `${action} successfully`);
        setTimeout(() => navigate("/"), 1500);
      } else {
        message.error(res.data.message || "Action failed");
      }
    } catch (err) {
      message.error(err.response?.data?.message || "Something went wrong");
    } finally {
      throttle.current = false;
      setLoading(false);
    }
  };

  const handleConfirmRejection = async () => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    if (!rejectionRemarks.trim()) {
      message.warning("Please enter rejection remarks");
      return;
    }

    if (throttle.current) return;
    throttle.current = true;
    setRejectionLoading(true);
    try {
      if (!(await confirmAction("reject", setRejectionLoading))) return;
      const payload = withActingRole({ remarks: rejectionRemarks.trim() }, ACTING_ROLES.CNF_TEAM);
      const res = await apiClient.post(`/liner/sales-input/${id}/reject/`, payload);
      if (res.data.status === "success") {
        message.success(res.data.message || "Job rejected successfully");
        setRejectionModalVisible(false);
        setTimeout(() => navigate("/"), 1500);
      } else {
        message.error(res.data.message || "Rejection failed");
      }
    } catch (err) {
      message.error(err.response?.data?.message || "Something went wrong");
    } finally {
      throttle.current = false;
      setRejectionLoading(false);
    }
  };

  const handleSave = async () => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    if (isLiner && releaseOrderFileMissing(savedRO, roToggle, releaseOrderFiles)) {
      message.error(RELEASE_ORDER_FILE_MISSING);
      return;
    }
    if (throttle.current) return;
    throttle.current = true;
    setLoading(true);
    try {
      if (!(await confirmAction("save", setLoading))) return;
      // Also PATCH for CNF (not just admin) so placement edits they made
      // (Date/Time, Pickup/Delivery, Remarks) actually persist on plain Save.
      if (canUpdateTransportation || isCNF) {
        const values = form.getFieldsValue();
        const commonPayload = buildCommonPayload(
          values,
          {
            releaseOrderFiles,
            bocFiles,
            haulageCostFiles,
            loadListFiles,
            lpoFiles,
            invoiceFiles,
            hcsFiles,
            croFiles,
            edFiles,
            haulierNoteFiles,
            preAlertFiles,
            bankSlips,
            attachments,
            hblFiles,
            salesExecutiveFiles,
          },
          { remarks, otherCharges, jobData: initialJob, includeApprovalDetails: false }
        );
        const payload = {
          ...commonPayload,
          ...(isLiner && releaseOrderAnswer(savedRO, roToggle)),
          ...(isLiner && actualEtaAnswer(values)),
        };

        // Saved as CNF Team: a user who is also Sales HOD is otherwise read-only here.
        await apiClient.patch(`/liner/sales-input/${id}/`, withActingRole(payload, ACTING_ROLES.CNF_TEAM));
      }


      let saveMessage = "Saved successfully";

      if (isCNF) {

        const values = form.getFieldsValue();
        const cnfPayload = {
          general_remarks: remarks,
          approval_details: { id: ad.id, cnf_remarks: values.cnf_remarks },
          ...(isForwarding && currentStage === "3" && { haulier_code: values.haulier_code }),
          ...(canEditPlacement && { transportation_rows: buildTransportationRows(values) }),
          ...(isLiner && !mandatoryDocsLocked && {
            is_load_list_required: loadListToggle,
            is_haulier_note_required: haulierNoteToggle,
            ed_selection: edToggle ? "YES" : "NO",
          }),
        };

        if (CNF_POST_CS_HOD_STAGES.includes(currentStage)) {
       
          const res = await apiClient.post(`/liner/sales-input/${id}/save-documents/`, withActingRole(cnfPayload, ACTING_ROLES.CNF_TEAM));
          if (typeof res.data?.message === "string") saveMessage = res.data.message;
        } else if (!canUpdateTransportation) {
          
          await apiClient.patch(`/liner/sales-input/${id}/`, withActingRole(cnfPayload, ACTING_ROLES.CNF_TEAM));
        }
      }

      message.success(saveMessage);
      setTimeout(() => navigate("/"), 1500);
    } catch (err) {
      console.error("Save error:", err);
      const errorMsg = typeof err.response?.data?.message === "string" ? err.response?.data?.message : "Failed to save";
      message.error(errorMsg);
    } finally {
      throttle.current = false;
      setLoading(false);
    }
  };

  const historyColumns = [
    { title: "Stage", dataIndex: "stage", key: "stage" },
    { title: "Pending With", dataIndex: "pending_with", key: "pending_with", render: (pw) => pw || "N/A" },
    {
      title: "Updated By",
      dataIndex: "updated_by_user_name",
      key: "updated_by_user_name",
      render: (name, record) => (
        <Space direction="vertical" size={0}>
          <ScrollSafeTooltip title={record.updated_by_user_email || null}>
            <span>{name || record.updated_by_name || "N/A"}</span>
          </ScrollSafeTooltip>
          <span style={{ fontSize: 11, color: "#6b7280" }}>
            {record.updated_by_department || record.updated_by_role || ""}
          </span>
        </Space>
      )
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s) => (
        <Tag color={STATUS_COLOR[s] || STATUS_COLOR[s?.toLowerCase()] || "default"} style={{ fontWeight: 'bold', fontSize: '13px', padding: '0 10px' }}>
          {s?.toUpperCase()}
        </Tag>
      ),
    },
    {
      title: "Remarks",
      dataIndex: "remarks",
      key: "remarks",
      width: 320,
      render: (value) => <RemarksCell value={value} />,
    },
    {
      title: "Updated Date",
      dataIndex: "created_at",
      key: "created_at",
      render: (d) => d ? dayjs(d).tz("Asia/Dubai").format("DD-MM-YYYY HH:mm") : "N/A"
    }
  ];

  return (
    <div style={{ padding: "10px 20px 20px 20px", backgroundColor: "#eff8ff", minHeight: "100vh" }}>
      <Spin spinning={loading}>
        <CnfNoRoleContext.Provider value={cnfNoRole}>
        <CnfUploadLockedContext.Provider value={cnfUploadLocked}>
        <Form form={form} layout="vertical">
          
          {/* ════════ EXPORT DETAILS (HEADER) ════════ */}
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="basil:document-solid" title="EXPORT DETAILS" open={open.export} onToggle={() => toggle("export")} />}
          >
            <div style={{ display: open.export ? "block" : "none" }}>
              {(isLiner || isForwarding) && isJobRejected(initialJob) && <RejectionReasonBox jobData={initialJob} style={{ marginBottom: 12 }} />}
              <Row gutter={[16, 8]}>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Number" name="export_number"><Input placeholder="Export Number" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Created Date" name="export_created_date"><Input placeholder="Export Created Date" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Customer Name" name="customer_name"><Input placeholder="Customer Name" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Carrier Name" name="carrier_name"><Input placeholder="Carrier Name" disabled variant="filled" /></Form.Item></Col>
                {/* <Col xs={24} md={6}>
                  <Form.Item className={Styles.formLabel} label="Status">
                    <Tag color={STATUS_COLOR[initialJob?.status] || STATUS_COLOR[initialJob?.status?.toLowerCase()] || "cyan"} style={{ fontWeight: 'bold', fontSize: '13px', padding: '0 10px' }}>{(initialJob?.status || "DRAFT").toUpperCase()}</Tag>
                  </Form.Item>
                </Col> */}
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Contact PIC" name="contact_pic"><Input placeholder="Contact PIC" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Phone" name="phone_no"><Input placeholder="Phone No" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Email" name="email"><Input placeholder="Email" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Commodity" name="commodity"><Input placeholder="Commodity" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Created By" name="created_by_name"><Input placeholder="Export Created By" disabled variant="filled" /></Form.Item></Col>
              </Row>
            </div>
          </Card>

          {/* ════════ CONTAINER DETAILS ════════ */}
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="octicon:container-24" title="CONTAINER DETAILS" open={open.container} onToggle={() => toggle("container")} />}
          >
            <div style={{ display: open.container ? "block" : "none" }}>
              <Form.List name="containerRows">
                {(fields) => (
                  fields.map(({ key, name, ...rest }) => (
                    <Row gutter={16} key={key} align="middle">
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "equipment_type"]} label="Equipment Type"><EquipmentTypeSelect disabled /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quantity"]} label="Qty"><Input placeholder="Qty" disabled variant="filled" /></Form.Item></Col>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "category"]} label="Category"><CategorySelect disabled /></Form.Item></Col>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quote"]} label="Quote"><TextArea placeholder="Quote" disabled variant="filled" autoSize={{ minRows: 1 }} /></Form.Item></Col>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "cost"]} label="Cost"><TextArea placeholder="Cost" disabled variant="filled" autoSize={{ minRows: 1 }} /></Form.Item></Col>
                    </Row>
                  ))
                )}
              </Form.List>
              <Row gutter={16} style={{ marginTop: 8 }}>
                <Col xs={24}>
                  <Form.Item className={Styles.formLabel} label="Other Charges">
                    <Input.TextArea
                      className={Styles.textAreaField}
                      value={otherChargesDisplay}
                      placeholder="No other charges"
                      disabled
                      variant="filled"
                      autoSize={{ minRows: 2 }}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </div>
          </Card>

          {/* ════════ OTHER DETAILS (POL/POD etc) ════════ */}
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="mingcute:ship-fill" title="OTHER DETAILS" open={open.otherDetails} onToggle={() => toggle("otherDetails")} />}
          >
            <div style={{ display: open.otherDetails ? "block" : "none" }}>
              <Row gutter={16}>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Port Of Loading" name="port_of_loading"><Input placeholder="Port of Loading" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Port Of Discharge" name="port_of_discharge"><Input placeholder="Port of Discharge" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Final Port Of Discharge" name="final_pod"><Input placeholder="Final Port of Discharge" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Terms of Shipment" name="terms_of_shipment"><Input placeholder="Terms of Shipment" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}>
                  <Form.Item label="Haulier Code" name="haulier_code" className={Styles.formLabel}>
                    <Input placeholder="Haulier Code" disabled={cnfNoRole || !(isForwarding && currentStage === "3")} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Special Instruction if Any" name="special_instructions"><TextArea placeholder="Special Instructions" className={Styles.textAreaField} disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>
                {/* <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Remarks" name="remarks"><TextArea placeholder="Remarks" disabled variant="filled" rows={3} /></Form.Item></Col> */}
                {executiveDocs.length > 0 ? (
                  <Col xs={24} md={12}><Form.Item label="Executive Documents" className={Styles.formLabel}><FileChipList files={executiveDocs} disabled onPreview={(i) => openPreview(executiveDocs, i)} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                ) : null}
                <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Executive" name="name_of_executive"><Input placeholder="Sales Executive" disabled variant="filled" /></Form.Item></Col>
                {/* Sales HOD picked at Sales Input, read-only (not a form field, so Save / Approve send the same values as before) */}
                <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Sales HOD"><Input placeholder="Sales HOD" value={initialJob?.sales_hod || ""} disabled variant="filled" /></Form.Item></Col>
              </Row>
              <Row gutter={16} style={{ marginTop: 8 }}>
                {/* Liner: shown only when HBL was ticked at creation */}
                {(!isLiner || normalizeBoolean(initialJob?.hbl)) && <Col xs={12} md={6} style={hiddenServiceStyle("hbl")}><Form.Item name="hbl" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>{hblLabel}</span></Checkbox></Form.Item></Col>}
                <Col xs={12} md={6} style={hiddenServiceStyle("fac")}><Form.Item name="fac" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>HCS</span></Checkbox></Form.Item></Col>
                <Col xs={12} md={6} style={hiddenServiceStyle("documentation")}><Form.Item name="documentation" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Documentation</span></Checkbox></Form.Item></Col>
                <Col xs={12} md={6} style={hiddenServiceStyle("transportation")}><Form.Item name="transportation" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Transportation</span></Checkbox></Form.Item></Col>
                {noServiceSelected && <Col span={24}><span style={{ color: "rgba(0, 0, 0, 0.45)" }}>No additional services selected by Sales.</span></Col>}
              </Row>
            </div>
          </Card>

          {/* ════════ PLACEMENT DETAILS ════════ */}
          {form.getFieldValue("transportation") && (
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="hugeicons:delivery-truck-02" title="PLACEMENT DETAILS" open={open.placement} onToggle={() => toggle("placement")} />}
          >
            <div style={{ display: open.placement ? "block" : "none" }}>
              <Form.List name="placementRows">
                {(fields, { add, remove }) => (
                  <>
                    {fields.map(({ key, name, ...restField }) => (
                      <Row key={key} gutter={16} align="middle" style={{ marginBottom: '16px' }}>
                        <Col xs={24} md={4}><Form.Item {...restField} name={[name, "equipment_type"]} label="Equipment Type"><EquipmentTypeSelect disabled={!canUpdateTransportation} /></Form.Item></Col>
                        <Col xs={24} md={4}><Form.Item {...restField} name={[name, "no_of_containers"]} label="Volume"><InputNumber placeholder="Qty" precision={0} min={0} style={{ width: "100%" }} disabled={!canUpdateTransportation} variant={canUpdateTransportation ? "outlined" : "filled"} /></Form.Item></Col>
                        <Col xs={24} md={4}><Form.Item {...restField} name={[name, "category"]} label="Category"><CategorySelect disabled={!canUpdateTransportation} /></Form.Item></Col>
                        <Col xs={24} md={4}><Form.Item {...restField} name={[name, "placement_time"]} label="Date/Time"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime format="DD-MM-YYYY HH:mm" style={{ width: "100%" }} disabled={placementLocked} /></Form.Item></Col>
                        <Col xs={24} md={4}><Form.Item {...restField} name={[name, "pickup_location"]} label="Pickup/Delivery"><Input placeholder="Pickup/Delivery" disabled={placementLocked} variant={placementLocked ? "filled" : "outlined"} /></Form.Item></Col>
                        <Col xs={24} md={canUpdateTransportation ? 3 : 4}><Form.Item {...restField} name={[name, "special_remarks"]} label="Remarks"><TextArea placeholder="Remarks" disabled={placementLocked} variant={placementLocked ? "filled" : "outlined"} autoSize={{ minRows: 1 }} /></Form.Item></Col>
                        {canUpdateTransportation && (
                          <Col xs={24} md={1} style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: '0px' }}>
                            <Button
                              type="text"
                              danger
                              icon={<DeleteOutlined />}
                              onClick={() => remove(name)}
                              size="small"
                            />
                          </Col>
                        )}
                      </Row>
                    ))}
                    {canUpdateTransportation && (
                      <Button
                        type="dashed"
                        onClick={() => add()}
                        icon={<PlusOutlined />}
                        style={{ marginTop: '16px' }}
                      >
                        Add Placement Row
                      </Button>
                    )}
                  </>
                )}
              </Form.List>
            </div>
          </Card>
          )}

          {/* ════════ BOOKING DETAILS (Filled by CS) ════════ */}
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="fluent:box-24-filled" title="BOOKING DETAILS (Filled by CS)" open={open.booking} onToggle={() => toggle("booking")} />}
          >
            <div style={{ display: open.booking ? "block" : "none" }}>
              <Row gutter={[16, 16]}>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="AFSYS Job No." name="afsys_job_no"><Input placeholder="AFSYS Job No." disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Vessel" name="booking_vessel"><Input placeholder="Booking Vessel" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Voyage" name="booking_voyage"><Input placeholder="Booking Voyage" disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Vessel ETA Date" name="vessel_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Release ETA" name="vsl_initial_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label={isLiner ? "Actual ETA" : "Latest ETA"} name="vsl_latest_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled={!isLiner || cnfNoRole || cnfUploadLocked} format="DD-MM-YYYY" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="ETD" name="vsl_etd"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="POD ETA" name="pod_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>

                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Reference No./ BL No." name="booking_ref_no"><Input placeholder="Booking Reference No./ BL No." disabled variant="filled" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Load List Cut-Off Date & Time" name="ll_cut_off_datetime"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime style={{ width: "100%" }} disabled format="DD-MM-YYYY HH:mm" /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="SI Cut-Off Date & Time" name="si_cut_off_date"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime style={{ width: "100%" }} disabled format="DD-MM-YYYY HH:mm" /></Form.Item></Col>
                <Col xs={24} md={24}><Form.Item className={Styles.formLabel} label="Booking Remarks" name="booking_remarks"><TextArea placeholder="Booking Remarks" disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>
              </Row>
              <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
                <Col xs={24} md={12}>
                  {/* Liner only: CNF sees the Yes/No CS saved, may change it, and uploads when it is Yes. Other job types stay read-only. */}
                  {isLiner ? (
                    <DocSlot
                      label="Release Order(s)"
                      rule={roToggle ? "required" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch name="is_release_order_required" disabled={cnfNoRole || cnfUploadLocked} hasFiles={releaseOrderFiles.length > 0} /> }}
                      hint={!roToggle ? "Not needed. Choose Yes to upload." : releaseOrderFiles.length ? "Delete the file first to choose No." : null}
                    >
                      <DocUploadField label="Release Order" files={releaseOrderFiles} setFiles={setReleaseOrderFiles} color="blue" onPreview={openPreview} salesInputId={id} docType="Release Order" category="booking" user={user} isAdmin={isAdmin} deleteLocked savedDocIds={savedDocIds} disabled={!roToggle} />
                    </DocSlot>
                  ) : (
                    <Form.Item label="Release Order(s)" className={Styles.formLabel}>
                      <FileChipList files={releaseOrderFiles} onPreview={(i) => openPreview(releaseOrderFiles, i)} user={user} isAdmin={isAdmin} disabled />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24} md={12}><Form.Item label="BOC Attachment" className={Styles.formLabel}><FileChipList files={bocFiles} onPreview={(i) => openPreview(bocFiles, i)} user={user} isAdmin={isAdmin} disabled /></Form.Item></Col>
              </Row>
            </div>
          </Card>

          {/* ════════ CNF DOCUMENTATION ════════ */}
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="mdi:file-document-multiple-outline" title="CNF DOCUMENTATION" open={open.documentation} onToggle={() => toggle("documentation")} />}
          >
            <div style={{ display: open.documentation ? "block" : "none" }}>
              {isStage3 && (
                <div style={{ marginBottom: 16 }}>
                  <Tag color="error" icon={<Icon icon="mdi:alert-circle" />}>Stage 3 — Required Uploads</Tag>
                </div>
              )}
              <Row gutter={[16, 16]}>
                <Col xs={24} md={12}>
                  <Form.Item label={<span>Haulage Cost Sheet {isLiner && initialJob?.is_hod_approved && <span style={{ color: "#ff4d4f" }}>*</span>}</span>} className={Styles.formLabel}>
                    <DocUploadField label="Haulage Cost" files={haulageCostFiles} setFiles={setHaulageCostFiles} color="orange" onPreview={openPreview} salesInputId={id} docType="Haulage Cost" category="booking" user={user} isAdmin={isAdmin} deleteLocked={saveLockedDocs} savedDocIds={saveLockedDocs ? savedDocIds : undefined} disabled={isLiner && !initialJob?.is_hod_approved} restrictionMessage={isLiner && !initialJob?.is_hod_approved ? "Disabled until Sales HOD approves the job." : null} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  {isLiner ? (
                    <DocSlot
                      label="Haulier Note"
                      rule={haulierNoteToggle ? "optional" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch name="is_haulier_note_required" disabled={mandatoryDocsLocked || cnfNoRole || cnfUploadLocked} hasFiles={haulierNoteFiles.length > 0} /> }}
                      hint={!haulierNoteToggle ? "Not needed. Choose Yes to upload." : haulierNoteFiles.length ? "Delete the file first to choose No." : "Optional — you can submit without uploading."}
                    >
                      <DocUploadField label="Haulier Note" files={haulierNoteFiles} setFiles={setHaulierNoteFiles} color="geekblue" onPreview={openPreview} salesInputId={id} docType="Haulage Note" category="booking" user={user} isAdmin={isAdmin} deleteLocked savedDocIds={savedDocIds} disabled={!haulierNoteToggle} />
                    </DocSlot>
                  ) : (
                    <Form.Item label={<span>Haulier Note {initialJob?.is_hod_approved && <span style={{ color: "#ff4d4f" }}>*</span>}</span>} className={Styles.formLabel}>
                      <DocUploadField label="Haulier Note" files={haulierNoteFiles} setFiles={setHaulierNoteFiles} color="geekblue" onPreview={openPreview} salesInputId={id} docType="Haulage Note" category="booking" user={user} isAdmin={isAdmin} deleteLocked={isForwarding || mandatoryDocsLocked} savedDocIds={isForwarding ? savedDocIds : undefined} />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24} md={12}>
                  {isLiner ? (
                    <DocSlot
                      label="Customer Load List"
                      rule={loadListToggle ? "optional" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch name="is_load_list_required" disabled={mandatoryDocsLocked || cnfNoRole || cnfUploadLocked} hasFiles={loadListFiles.length > 0} /> }}
                      hint={!loadListToggle ? "Not needed. Choose Yes to upload." : loadListFiles.length ? "Delete the file first to choose No." : "Optional — you can submit without uploading."}
                    >
                      <DocUploadField label="Customer Load List" files={loadListFiles} setFiles={setLoadListFiles} color="gold" onPreview={openPreview} salesInputId={id} docType="Load List" category="booking" user={user} isAdmin={isAdmin} deleteLocked savedDocIds={savedDocIds} disabled={!loadListToggle} />
                    </DocSlot>
                  ) : (
                    <Form.Item label={<span>Load List {initialJob?.is_hod_approved && <span style={{ color: "#ff4d4f" }}>*</span>}</span>} className={Styles.formLabel}>
                      <DocUploadField label="Load List" files={loadListFiles} setFiles={setLoadListFiles} color="gold" onPreview={openPreview} salesInputId={id} docType="Load List" category="booking" user={user} isAdmin={isAdmin} deleteLocked={isForwarding || mandatoryDocsLocked} savedDocIds={isForwarding ? savedDocIds : undefined} disabled={!initialJob?.is_hod_approved} restrictionMessage={!initialJob?.is_hod_approved ? "Disabled until Sales HOD approves the job." : null} />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24} md={12}>
                  {isLiner ? (
                    <DocSlot
                      label="ED"
                      rule={edToggle ? "optional" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch name="ed_selection" disabled={mandatoryDocsLocked || cnfNoRole || cnfUploadLocked} hasFiles={edFiles.length > 0} /> }}
                      hint={!edToggle ? "Not needed. Choose Yes to upload." : edFiles.length ? "Delete the file first to choose No." : "Optional — you can submit without uploading."}
                    >
                      <DocUploadField label="ED" files={edFiles} setFiles={setEdFiles} color="geekblue" onPreview={openPreview} salesInputId={id} docType="ED" category="financial" user={user} isAdmin={isAdmin} deleteLocked savedDocIds={savedDocIds} disabled={!edToggle} />
                    </DocSlot>
                  ) : (
                    <Form.Item label="ED" className={Styles.formLabel}>
                      <DocUploadField label="ED" files={edFiles} setFiles={setEdFiles} color="geekblue" onPreview={openPreview} salesInputId={id} docType="ED" category="financial" user={user} isAdmin={isAdmin} deleteLocked={isForwarding} savedDocIds={isForwarding ? savedDocIds : undefined} />
                    </Form.Item>
                  )}
                </Col>
                <Col xs={24}>
                  <Form.Item label="CNF Remarks" name="cnf_remarks" className={Styles.formLabel}>
                    <TextArea placeholder="Enter CNF specific remarks here..." autoSize={{ minRows: 3 }} disabled={cnfNoRole || cnfUploadLocked} />
                  </Form.Item>
                </Col>
              </Row>
            </div>
          </Card>

          {/* ════════ ATTACHMENTS AND COMMENTS ════════ */}
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="mdi:comment-text-multiple-outline" title="ATTACHMENTS AND COMMENTS" open={open.attachments} onToggle={() => toggle("attachments")} />}
          >
            <div style={{ display: open.attachments ? "block" : "none" }}>
              <Row gutter={32}>
                <Col xs={24} md={12}>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>REMARKS</Typography.Text>
                  <div style={{ maxHeight: 300, overflowY: 'auto', marginBottom: 16 }}>
                    {remarks.map((r, i) => {
                      const isObject = typeof r === 'object' && r !== null;
                      const text = isObject ? r.text : r;
                      const authorName = isObject ? r.user_name : null;
                      const canDelete = !cnfNoRole && canDeleteRemark(r);
                      return (
                        <div key={i} style={{ position: 'relative', padding: '12px 32px 12px 12px', backgroundColor: '#f9f9f9', border: '1px solid #e5e7eb', borderRadius: 8, marginBottom: 8 }}>
                          {canDelete && <Button type="text" size="small" danger icon={<DeleteOutlined />} style={{ position: "absolute", top: 6, right: 6 }} onClick={() => setRemarks((p) => p.filter((_, j) => j !== i))} />}
                          <p style={{ margin: 0, fontSize: 13, color: '#1f2937', whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{text}</p>
                          {authorName && <Typography.Text style={{ fontSize: '12px', fontWeight: 500, color: '#4b5563', display: 'block', marginTop: 6 }}>— {authorName} {r.date ? `on ${dayjs(r.date).tz("Asia/Dubai").format("DD-MM-YYYY HH:mm")}` : ""}</Typography.Text>}
                        </div>
                      );
                    })}
                    {remarks.length === 0 && <Typography.Text type="secondary" style={{ fontStyle: 'italic', fontSize: 12 }}>No general remarks yet.</Typography.Text>}
                  </div>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>ADD REMARK</Typography.Text>
                  <TextArea value={newRemark} onChange={(e) => setNewRemark(e.target.value)} placeholder="Enter your remarks here…" autoSize={{ minRows: 3, maxRows: 8 }} style={{ marginBottom: 12 }} disabled={cnfNoRole || cnfUploadLocked} />
                  <Button type="primary" onClick={() => { if (newRemark.trim()) { setRemarks(p => [...p, createRemark(newRemark, user)]); setNewRemark(""); } }} icon={<PlusOutlined />} disabled={cnfNoRole || cnfUploadLocked}>Add Remark</Button>
                </Col>
                <Col xs={24} md={12}>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>GENERAL ATTACHMENTS</Typography.Text>
                  <DocUploadField label="Attachment" files={attachments} setFiles={setAttachments} color="blue" onPreview={openPreview} salesInputId={id} category="attachments" docType="Attachment" user={user} isAdmin={isAdmin} deleteLocked={saveLockedDocs} savedDocIds={saveLockedDocs ? savedDocIds : undefined} />
                </Col>
              </Row>
            </div>
          </Card>

          {/* ════════ APPROVAL STATUS (HISTORY) ════════ */}
          <Card
            className={Styles.card}
            bordered
            title={<CardHeader icon="mdi:check-decagram-outline" title="APPROVAL STATUS & HISTORY" open={open.approvalStatus} onToggle={() => toggle("approvalStatus")} />}
          >
            <div style={{ display: open.approvalStatus ? "block" : "none" }}>
              <Table dataSource={history} columns={historyColumns} rowKey="id" pagination={false} size="small" scroll={{ x: 'max-content' }} />
            </div>
          </Card>

          {/* ACTION BUTTONS (BOTTOM CENTER) */}
          <div style={{ marginTop: '32px', display: 'flex', justifyContent: 'center', gap: 24, width: '100%', paddingBottom: '40px', flexWrap: 'wrap', alignItems: 'center' }}>
            {forwardingClosed ? null : cnfNoRole ? (
              <Button
                size="large"
                data-leave disabled={false} onClick={() => confirmLeave(navigate)}
                icon={<Icon icon="mdi:close" />}
                style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
              >
                Cancel
              </Button>
            ) : showSubmitAction ? (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 16, width: '100%', flexWrap: 'wrap', alignItems: 'center' }}>
                <Button
                  type="primary"
                  size="large"
                  onClick={() => handleAction("Approved")}
                  icon={<Icon icon="mdi:check-circle" />}
                  loading={loading}
                  disabled={isDocumentUploading || loading || !hasRequiredDocs}
                  style={{ borderRadius: 8, height: 48, padding: "0 40px", backgroundColor: "#10b981", borderColor: "#10b981", fontSize: 16, fontWeight: '600' }}
                >
                  {isStage3 ? "Submit & Verify (CNF)" : "Submit & Verify(CNF)"}
                </Button>
                <Button
                  danger
                  size="large"
                  onClick={() => handleAction("Rejected")}
                  icon={<Icon icon="mdi:close-circle" />}
                  loading={loading}
                  disabled={isDocumentUploading || loading}
                  style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
                >
                  Reject
                </Button>
                <Button
                  size="large"
                  onClick={handleSave}
                  icon={<Icon icon="mdi:content-save-outline" />}
                  loading={loading}
                  disabled={isDocumentUploading || loading || !(canSave || canEditPlacement)}
                  style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600', color: '#1677ff', borderColor: '#1677ff' }}
                >
                  Save
                </Button>
                <Button
                  size="large"
                  data-leave disabled={false} onClick={() => confirmLeave(navigate)}
                  icon={<Icon icon="mdi:close" />}
                  style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <>
                <div style={{ width: '100%', borderTop: '1px solid #f0f0f0', paddingTop: '16px', display: 'flex', justifyContent: 'center', gap: 16 }}>
                  <Button
                    size="large"
                    onClick={handleSave}
                    icon={<Icon icon="mdi:content-save-outline" />}
                    loading={loading}
                    disabled={isDocumentUploading || loading || !(canSave || canEditPlacement)}
                    style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600', color: '#1677ff', borderColor: '#1677ff' }}
                  >
                    Save
                  </Button>
                  {/* Liner: CNF can reject before Sales HOD approves too — the reject endpoint
                      and its modal are stage-agnostic already, this button was just missing here. */}
                  {isLiner && !isLinerCompleted && (
                    <Button
                      danger
                      size="large"
                      onClick={() => handleAction("Rejected")}
                      icon={<Icon icon="mdi:close-circle" />}
                      loading={loading}
                      disabled={isDocumentUploading || loading}
                      style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
                    >
                      Reject
                    </Button>
                  )}
                  <Button
                    size="large"
                    data-leave disabled={false} onClick={() => confirmLeave(navigate)}
                    icon={<Icon icon="mdi:close" />}
                    style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
                  >
                    Cancel
                  </Button>
                </div>
              </>
            )}
          </div>
        </Form>
        </CnfUploadLockedContext.Provider>
        </CnfNoRoleContext.Provider>
      </Spin>

      {/* ── Preview Modal ── */}
      <Modal open={previewVisible} footer={null} title="Document Preview" onCancel={() => setPreviewVisible(false)} width="90%" style={{ top: 20 }} styles={{ body: { height: "87vh", padding: 0 } }} destroyOnHide>
        {previewVisible && previewUrls.length > 0 && (
          <MultiFileViewer
            files={previewUrls.map((item) => {
              const url = typeof item === "string" ? item : item.url || item.file_url || "";
              const name = item?.name || item?.file_name || decodeURIComponent(url.split("/").pop() || "unknown");
              return { url, name, mimeType: item?.mimeType };
            })}
            defaultIndex={previewIndex || 0}
          />
        )}
      </Modal>

      {/* Rejection Remarks Modal */}
      <Modal
        title="Reject Job"
        open={rejectionModalVisible}
        onCancel={() => setRejectionModalVisible(false)}
        footer={[
          <Button key="cancel" onClick={() => setRejectionModalVisible(false)}>
            Cancel
          </Button>,
          <Button key="reject" danger type="primary" loading={rejectionLoading} disabled={isDocumentUploading || rejectionLoading} onClick={handleConfirmRejection}>
            Confirm Rejection
          </Button>,
        ]}
        width={600}
      >
        <div style={{ marginBottom: 16 }}>
          <p style={{ fontWeight: 600, marginBottom: 8 }}>Please enter rejection remarks:</p>
          <Input.TextArea
            rows={4}
            placeholder="Enter rejection reason (e.g., 'Missing HBL document', 'Invalid port codes', etc.)"
            value={rejectionRemarks}
            onChange={(e) => setRejectionRemarks(e.target.value)}
            style={{ borderRadius: 4 }}
          />
          <p style={{ fontSize: 12, color: isStage3 || isForwarding ? "#666" : "#cf1322", marginTop: 8 }}>
            {isForwarding
              ? "The job goes back to the Sales Executive to re-verify and resubmit."
              : isStage3
              ? "The job returns to Stage 2 for review."
              : "The job is sent back to Stage 1 and a new request must be created. This cannot be undone."}
          </p>
        </div>
      </Modal>
    </div>
  );
};

/* ── wrap with guard ── */
const CnfUpdate = () => (
  <ProtectedApprovalRoute routeKey="cnf-update">
    {({ jobData, user }) => <CnfUpdatePage jobData={jobData} user={user} />}
  </ProtectedApprovalRoute>
);

export default CnfUpdate;
