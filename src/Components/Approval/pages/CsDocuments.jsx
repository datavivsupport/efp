import { useState, useRef, useEffect, useMemo, createContext, useContext } from "react";
import { useNavigate, useParams } from "react-router";
import {
  Alert, Card, Row, Col, Typography, Tag, Table, Button,
  Input, InputNumber, Space, Spin, Modal, message, Upload, Select, Form, Checkbox, DatePicker, Switch
} from "antd";
import { Icon } from "@iconify/react";
import {
  CheckCircleOutlined, EyeOutlined,
  UploadOutlined, DeleteOutlined, PlusOutlined, EditOutlined, CheckOutlined
} from "@ant-design/icons";
import dayjs from "../../../dayjs-config";
import ProtectedApprovalRoute from "../ProtectedApprovalRoute";
import { renderUserOption, renderUserLabel, userOptionLabel } from "../../StatusDot";
import MultiFileViewer from "../../Viewer/MultiFileViewer";
import ScrollSafeTooltip, { RemarksCell } from "../../ScrollSafeTooltip";
import apiClient from "../../../api/apiclient";
import { EFP_HODS_URL } from "../../../utils/efpAccess";
import { uploadErrorMessage } from "../../../api/uploadError";
import { deleteDocument } from "../../../utils/documentApi";
import { computeUserRoles } from "../utils/roleUtils";
import { isCnfDataVisibleToCS, canCSEditPlacement } from "../utils/sectionLocks";
import { hasOptionalCsHod, isCsDocumentsSubmitted, isCrossTradeJob, isWithCsHod, isWorkflowCompleted, isJobRejected } from "../utils/jobContextUtils";
import { confirmAction, confirmLeave } from "../utils/confirmAction";
import { isWithinUploadLimit } from "../utils/fileSizeLimit";
import { savedDocIdSet, usesDraftUploads, isRejectedBackToCs, isCsOwnedDoc, lockedDocIdSet } from "../utils/draftDocs";
import { isCnfInvolved, normalizeBoolean, yesWhereFilesExist, releaseOrderAnswer, releaseOrderFileMissing, RELEASE_ORDER_FILE_MISSING } from "../utils/formUtils";
import { buildTransportationRows } from "../utils/payloadBuilders";
import { mapJobToFormValues, partitionDocuments } from "../utils/formMapper";
import { getAdditionalDocs, isMandatoryDocDeleteLocked } from "../utils/additionalDocs";
import { createRemark, canDeleteRemark } from "../utils/remarksUtils";
import { ACTING_ROLES, withActingRole } from "../utils/actingRole";
import DocStatusTags from "../components/Common/DocStatusTags";
import UploadButtonWithLimit from "../components/Common/UploadButtonWithLimit";
import RejectionReasonBox from "../components/Common/RejectionReasonBox";
import CrossTradeDocuments, { Gate, DocSlot, RequirementSwitch } from "../components/CrossTrade/CrossTradeDocuments";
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
// Liner: until CS submits the documents, any CS user may delete files in the open slots
const CsPreSubmitDeleteContext = createContext(false);
// Job completed, or (Liner / Cross Trade) with the CS HOD: every upload slot on the page is closed
const JobCompletedLockContext = createContext(false);

const FileChipList = ({ files, color = "blue", onRemove, onPreview, onRemarkChange, disabled, user, isAdmin, additionalFiles = [], showStatus = false, deleteLocked = false, submittedAtStage, savedDocIds, preSubmitDelete = false }) => (
  <div style={{ marginTop: 8 }}>
    {files.map((file, i) => {
      const isPending = !!file.pending;
      const isOwner = file.uploaded_by_user === user?.id || !file.id;
      const canEditFile = !disabled && (isAdmin || isOwner || isPending);
      const canDeleteFile = canEditFile || (!disabled && preSubmitDelete);
      // Only mandatory documents (the fields given submittedAtStage) are ever locked.
      const isDeleteLocked = submittedAtStage != null && !isPending && isMandatoryDocDeleteLocked(file, deleteLocked, submittedAtStage);
      return (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px', padding: '8px', border: `1px solid ${isPending ? '#faad14' : '#f0f0f0'}`, borderRadius: '4px', backgroundColor: isPending ? '#fffbe6' : '#fafafa' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", flex: 1, minWidth: 0 }}>
              <Icon icon="famicons:document-attach" style={{ color: isPending ? '#faad14' : '#747474', flexShrink: 0 }} />
              <Typography.Text style={{ whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{file.name || file.file_name}</Typography.Text>
              {isPending
                ? <Tag color="warning" style={{ fontSize: 10, margin: 0 }}>uploading...</Tag>
                : file.uploaded_by_user_name && (
                  <Typography.Text style={{ fontSize: '12px', fontWeight: 500, color: '#4b5563', marginLeft: 4, minWidth: 0, whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>({file.uploaded_by_user_name})</Typography.Text>
                )
              }
              <DocStatusTags file={file} isAdditional={additionalFiles.includes(file)} showStatus={showStatus} />
            </div>
            <Space>
              {!isPending && <ScrollSafeTooltip title="Preview"><Button icon={<EyeOutlined />} type="link" size="small" disabled={false} data-preview onClick={() => onPreview(i)} /></ScrollSafeTooltip>}
              {canDeleteFile && !isDeleteLocked && !savedDocIds?.has(file.id) && <ScrollSafeTooltip title="Delete"><Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => onRemove(i)} /></ScrollSafeTooltip>}
            </Space>
          </div>
          {canEditFile ? (
            <TextArea className={Styles.remarkInput} size="large" placeholder="Remarks..." value={file.remarks || ""} onChange={(e) => onRemarkChange(i, e.target.value)} autoSize={{ minRows: 1 }} style={{ fontSize: '12px', marginTop: '2px', padding: "7px", whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }} />
          ) : (
            file.remarks && <Typography.Text className={Styles.remarkInput} type="secondary" italic style={{ fontSize: '10px', paddingLeft: '4px', whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{file.remarks}</Typography.Text>
          )}
        </div>
      );
    })}
  </div>
);


const DocUploadField = ({ label, files, setFiles, salesInputId, docType, category, onPreview, user, isAdmin, disabled: disabledProp = false, additionalFiles = [], showStatus = false, deleteLocked = false, submittedAtStage, savedDocIds, ownerOnlyDelete = false }) => {
  const jobCompletedLock = useContext(JobCompletedLockContext);
  const disabled = disabledProp || jobCompletedLock;
  const debounceTimerField = useRef(null);
  const pendingCountRef = useRef(0);
  // ED (CNF-owned) and general attachments keep the uploader-only rule
  const preSubmitDelete = useContext(CsPreSubmitDeleteContext) && !ownerOnlyDelete;

  const handleBeforeUpload = async (file) => {
    if (!file) {
      message.error("No file selected");
      return false;
    }
    if (!salesInputId) {
      message.warning("Job ID missing - cannot upload document");
      return false;
    }
    if (!docType || !category) {
      message.error("Document type or category is missing");
      return false;
    }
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
      _localFile: file,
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
          created_at: d.created_at, is_cs_hod_approved: d.is_cs_hod_approved, stage_uploaded: d.stage_uploaded,
          uploaded_by_user: user?.id,
          uploaded_by_user_name: d.uploaded_by_user_name || "Me",
        } : f));
        message.success(res.data.message || `${label} uploaded successfully`);
      } else {
        setFiles((prev) => prev.filter((f) => f._tempId !== tempId));
        message.error(`Upload failed: ${res.data.message || `${label} was rejected by the server.`}`);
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
      {files.length > 0 && (
        <FileChipList
          files={files}
          onRemove={(i) => {
            const f = files[i];
            if (!f) return;
            if (submittedAtStage != null && f.id && !f.pending && isMandatoryDocDeleteLocked(f, deleteLocked, submittedAtStage)) return;
            if (f.id && savedDocIds?.has(f.id)) return;
            if (f?.id && !f.pending) {
              Modal.confirm({
                title: "Delete attachment?",
                content: "Are you sure you want to delete this attachment? This action cannot be undone.",
                okText: "Delete",
                okType: "danger",
                cancelText: "Cancel",
                onOk: async () => {
                  const prev = files;
                  setFiles((p) => p.filter((ff) => ff.id !== f.id));
                  try {
                    await deleteDocument(salesInputId, f.id);
                    message.success("Attachment deleted");
                  } catch (err) {
                    setFiles(prev);
                    message.error(err.response?.data?.message || "Failed to delete attachment");
                  }
                },
              });
            } else {
              setFiles((p) => p.filter((_, j) => j !== i));
            }
          }}
          onPreview={(i) => onPreview(files, i)}
          onRemarkChange={handleRemarkChange}
          user={user}
          isAdmin={isAdmin}
          disabled={disabled}
          additionalFiles={additionalFiles}
          showStatus={showStatus}
          deleteLocked={deleteLocked}
          submittedAtStage={submittedAtStage}
          savedDocIds={savedDocIds}
          preSubmitDelete={preSubmitDelete}
        />
      )}
    </div>
  );
};

/* ── main page ── */
const CsDocumentsPage = ({ jobData: initialJob, user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form] = Form.useForm();

  const { isAdmin, isCS, isCSHOD } = computeUserRoles(user);
  const currentStage = String(initialJob?.current_stage || "4");
  const canEditBookingTechnical = isAdmin && isCS;
  const canEditBocAttachment = isCS;
  const canEditEtaFields = isCS;
  const hideCnfFromCS = isCS && !isCnfDataVisibleToCS(initialJob);
  
  const transportationSelected = normalizeBoolean(initialJob?.transportation);
  const hideCnfDetailsCard = hideCnfFromCS || (!isCnfInvolved(initialJob) && !isAdmin); // CNF card: whenever CNF is part of the job
 
  // CS HOD / Accounts rejected the job back to CS: until CS submits again, any CS member may
  // delete CS's own documents (LPO, Invoice, ...) - the backend allows the same (rejected_back_to_cs)
  const rejectedToCs = isCS && isRejectedBackToCs(initialJob);
  const lpoInvoiceDeleteLocked = isCsDocumentsSubmitted(initialJob) && !rejectedToCs;
 
  const [savedDocIds, setSavedDocIds] = useState(() => {
    const docs = initialJob?.documents || [];
    // Liner / Forwarding / Cross Trade: every saved file is locked - mandatory or not. Only this
    // user's drafts (uploaded, not yet Saved / Submitted - backend is_saved false) stay deletable.
    if (usesDraftUploads(initialJob)) return rejectedToCs ? lockedDocIdSet(initialJob) : savedDocIdSet(docs);
    const idsOf = (list) => list.map((d) => d?.id).filter((docId) => docId != null);
    // LPO / Invoice are mandatory: once CS has submitted, every one already on the job stays,
    // additional uploads included — not only the first set isMandatoryDocDeleteLocked covers
    if (lpoInvoiceDeleteLocked) {
      const { lpoFiles: lpo, invoiceFiles: invoice } = partitionDocuments(docs, initialJob?.name_of_executive);
      return new Set(idsOf([...lpo, ...invoice]));
    }
    return new Set();
  });
  // Placement Details stays open to CS until they submit the documents — see sectionLocks.js
  const canEditPlacement = canCSEditPlacement({
    isAdmin, isCS, currentStage, jobData: initialJob,
  });
   
  const placementLocked = !canEditPlacement;

  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState({
    export: true, container: true, otherDetails: true, placement: true, booking: true, cnfDetails: true, documents: true, attachments: true, approvalStatus: true, crossTradeDocs: true
  });

  /* File States */
  const [lpoFiles, setLpoFiles] = useState([]);
  const [invoiceFiles, setInvoiceFiles] = useState([]);
  const [hblFiles, setHblFiles] = useState([]);
  const [hcsFiles, setHcsFiles] = useState([]);
  const [edFiles, setEdFiles] = useState([]);
  const [preAlertFiles, setPreAlertFiles] = useState([]);
  const [agentDebitCreditFiles, setAgentDebitCreditFiles] = useState([]);
  const [releaseOrderFiles, setReleaseOrderFiles] = useState([]);
  const [bocFiles, setBocFiles] = useState([]);
  const [haulageCostFiles, setHaulageCostFiles] = useState([]);
  const [haulierNoteFiles, setHaulierNoteFiles] = useState([]);
  const [loadListFiles, setLoadListFiles] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [executiveDocuments, setExecutiveDocuments] = useState([]);
  const [salesExecutiveFiles, setSalesExecutiveFiles] = useState([]);

  const [remarks, setRemarks] = useState([]);
  const [newRemark, setNewRemark] = useState("");
  const [otherCharges, setOtherCharges] = useState([]);
  const [otherChargesRemarks, setOtherChargesRemarks] = useState("");
  const otherChargesDisplay = otherCharges.length > 0
    ? otherCharges.join(", ")
    : otherChargesRemarks || "";
  const [csHodOptions, setCsHodOptions] = useState([]);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [previewIndex, setPreviewIndex] = useState(0);

  // Rejection Modal State
  const [rejectionModalVisible, setRejectionModalVisible] = useState(false);
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [rejectionLoading, setRejectionLoading] = useState(false);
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

  const throttle = useRef(false);
  const isDocumentUploading = [
    releaseOrderFiles,
    bocFiles,
    haulageCostFiles,
    haulierNoteFiles,
    loadListFiles,
    lpoFiles,
    invoiceFiles,
    hblFiles,
    hcsFiles,
    edFiles,
    preAlertFiles,
    attachments,
  ].some((files) => (files || []).some((f) => f?.pending));
 
  const isCrossTrade = isCrossTradeJob(initialJob);
  const hblLabel = isCrossTrade ? "BL" : "HBL"; // Cross Trade calls the HBL "BL" (display only; doc_type stays "HBL")
  // Cross Trade and Liner: CS HOD is optional - only a job with a CS HOD selected goes to CS HOD.
  const csHodOptional = isCrossTrade || initialJob?.job_type === "LINER";
  // LPO/Invoice Yes but no CS HOD selected -> the job skipped CS HOD after CS's submit, so a
  // CS HOD user has no action on it (no Save / Submit / Reject).
  const csHodSkipped = csHodOptional && !initialJob?.cs_hod
    && (initialJob?.is_lpo_required || initialJob?.is_invoice_required)
    && !["1", "2", "3", "4"].includes(currentStage);
  const hideCsHodActions = csHodSkipped && isCSHOD && !isAdmin;
  // Forwarding: Reject is always shown. It is enabled while the job is with CS Team for LPO /
  // Invoice (stage 4 — first pass, or sent back by CS HOD / Accounts) and disabled once CS
  // approves (stage 5+, with CS HOD / Accounts) until it comes back to CS. CS's approve at
  // stage 4 always moves the job to stage 5. Mirrors liner/forwarding.py cs_team_reject_blocked.
  const isForwarding = String(initialJob?.job_type || "").replace(/[_-]/g, " ").trim().toUpperCase() === "FORWARDING";
  const forwardingWithCsTeam = currentStage === "4";
  const forwardingRejectDisabled = isForwarding && !isAdmin && !forwardingWithCsTeam;
  const FORWARDING_REJECT_HINT = "CS Team has approved the documents. Reject opens again when the job comes back to CS Team.";
  // Forwarding stage 3: the job is with CNF for the Load List. CS's LPO / Invoice step starts when CNF
  // submits (stage 4), so DOCUMENTS is hidden and Submit is off; the backend refuses the uploads too
  // (liner/forwarding.py cs_documents_blocked). Booking details, Release Order and BOC stay open.
  const withCnfForLoadList = isForwarding && currentStage === "3";
  const WITH_CNF_HINT = "This job is with the CNF Team. LPO, Invoice and other documents open after CNF submits the Load List.";
  const rejectHint = withCnfForLoadList
    ? "This job is with the CNF Team. Reject opens when the job comes to CS Team."
    : FORWARDING_REJECT_HINT;
  const isLiner = initialJob?.job_type === "LINER";
  const loadListLabel = isLiner ? "Customer Load List" : "Load List"; // Liner calls the CNF Load List "Customer Load List" (display only)
  // A completed Liner job (stage 9) has nothing left to approve — CS keeps only Save / Cancel
  const isLinerCompleted = isLiner && (currentStage === "9" || isWorkflowCompleted(initialJob));
  // Forwarding / Liner / Cross Trade at stage 9: no uploads, no Save / Submit / Reject - only Cancel
  // (the backend refuses uploads on a completed job too)
  const jobCompleted = (isLiner || isCrossTrade || isForwarding) && currentStage === "9";
  // Liner / Cross Trade, job with the CS HOD: CS Team may Save the details it can edit here, but
  // documents, Yes/No, the CS HOD, Submit and Reject stay locked while the CS HOD reviews.
  const savesDetailsOnly = hasOptionalCsHod(initialJob) && isWithCsHod(initialJob) && !isAdmin;
  // Liner: CS may add container rows and edit saved ones only while the job is at CS level here -
  // stage 4 (LPO / Invoice), the first pass or sent back by CS HOD / Accounts - until CS submits.
  // Once it has moved on (CS HOD, Accounts, Pending Docs, Completed) the rows are read-only for CS,
  // the same as CS Update after Verify & Confirm. Saved rows stay read-only until Edit is clicked.
  const canEditContainerRows = isLiner && initialJob?.status !== "REJECTED-CLOSED"
    && (isAdmin || (isCS && currentStage === "4"));
  const [editingContainerIds, setEditingContainerIds] = useState(() => new Set());
  const containerRowId = (name) => form.getFieldValue(["containerRows", name, "id"]);
  const isContainerRowLocked = (name) => {
    if (!canEditContainerRows) return true;
    const rowId = containerRowId(name);
    return !!rowId && !editingContainerIds.has(rowId);
  };
  const setContainerRowEditing = (rowId, editing) =>
    setEditingContainerIds((prev) => {
      const next = new Set(prev);
      if (editing) next.add(rowId); else next.delete(rowId);
      return next;
    });
  const finishContainerRowEdit = async (name) => {
    try {
      await form.validateFields([["containerRows", name, "equipment_type"]]);
      setContainerRowEditing(containerRowId(name), false);
    } catch { /* keep the row open so the error stays visible */ }
  };
  const containerRowsPayload = () => (canEditContainerRows ? {
    container_details: (form.getFieldValue("containerRows") || []).map((r) => ({
      id: r.id,
      equipment_type: r.equipment_type,
      quantity: parseInt(r.quantity) || 0,
      category: r.category,
      quote: r.quote,
      cost: r.cost,
    })),
  } : {});
  const csPreSubmitDelete = (isLiner && isCS && !isAdmin && !isCsDocumentsSubmitted(initialJob)) || rejectedToCs;
  const lpoToggle = normalizeBoolean(Form.useWatch("is_lpo_required", form), initialJob?.is_lpo_required ?? true);
  const invoiceToggle = normalizeBoolean(Form.useWatch("is_invoice_required", form), initialJob?.is_invoice_required ?? true);
 
  const preAlertToggle = normalizeBoolean(Form.useWatch("is_pre_alert_required", form), initialJob?.is_pre_alert_required ?? true);
  const agentDebitCreditToggle = normalizeBoolean(Form.useWatch("is_agent_debit_credit_required", form), initialJob?.is_agent_debit_credit_required ?? false);
  // Liner: ED Yes/No - same field CNF sets on CNF Update (ed_selection); CS may set it here too
  const edRaw = Form.useWatch("ed_selection", form);
  const edToggle = typeof edRaw === "boolean" ? edRaw : initialJob?.ed_selection === "YES";
  const hasLpoOrInvoice = lpoFiles.length > 0 || invoiceFiles.length > 0;
 
  // Cross Trade: Agent Debit/Credit Note counts like LPO / Invoice (CS HOD optional, then Accounts)
  const hasAgentDebitCreditCT = isCrossTrade && (agentDebitCreditToggle || agentDebitCreditFiles.length > 0);
  const csHodForced = lpoToggle || invoiceToggle || hasLpoOrInvoice || hasAgentDebitCreditCT;
  const lpoRequired = (!isCrossTrade && !isLiner) || lpoToggle;
  const invoiceRequired = (!isCrossTrade && !isLiner) || invoiceToggle;

  const csHodRequired = (isCrossTrade || isLiner) ? csHodForced : true;
  // Cross Trade / Liner: CS HOD is optional. The selector shows when LPO/Invoice is involved, but the job
  // only goes to CS HOD approval if one is actually chosen; left blank, that step is skipped.
  const csHodWatched = Form.useWatch("cs_hod", form);
  const csHodFlag = csHodOptional ? csHodForced && !!csHodWatched : csHodForced;
 
  // Liner: the Release Order Yes/No is shared with CNF - either team may change it (see releaseOrderAnswer).
  // Kept in state because this page stays open after Save.
  const [savedRO, setSavedRO] = useState(initialJob?.is_release_order_required);
  const roWatched = Form.useWatch("is_release_order_required", form);
  const isROReqCT = normalizeBoolean(isLiner ? roWatched : undefined, savedRO);
  // Forwarding / Liner: a Release Order deleted after CS HOD / Accounts rejected the job must be
  // uploaded again before CS submits (the backend checks the same). Cross Trade goes back to
  // Booking Details, which has its own check.
  const releaseOrderMissing = (isForwarding || isLiner) && isROReqCT && !releaseOrderFiles.length;
 
  const isBOCReqCT = normalizeBoolean(Form.useWatch("is_boc_required", form), initialJob?.is_boc_required ?? true);
  
  const YES_LOCKED_HINT = "Delete the file first to choose No.";

  const hblSelected = normalizeBoolean(initialJob?.hbl);
  const hcsSelected = normalizeBoolean(initialJob?.fac);
  // Forwarding: HBL is always owed, whether or not the Sales Executive ticked it.
  const hblOwed = hblSelected || isForwarding;
  const NOT_SELECTED_BY_SALES = "Not selected by Sales Executive.";

  useEffect(() => {
    if (isCrossTrade || isLiner) form.setFieldsValue({ is_cs_hod_required: csHodFlag });
  }, [isCrossTrade, isLiner, csHodFlag, form]);

  useEffect(() => {
    if (isLiner && !csHodForced) form.setFieldsValue({ cs_hod: null });
  }, [isLiner, csHodForced, form]);

  const toggle = (key) => setOpen((p) => ({ ...p, [key]: !p[key] }));
  // Keep backend order as-is
  const history = initialJob?.approval_history || [];
  const ad = initialJob?.approval_details || {};

  /* Fetch CS HOD options: only users holding the EFP role "CS HOD", for every job type */
  useEffect(() => {
    apiClient.get(EFP_HODS_URL, { params: { role: "cs_hod" } }).then((res) => {
      const data = res.data?.results ?? res.data ?? [];
      setCsHodOptions(data.map((item) => ({ value: String(item.id), label: userOptionLabel(item), isOnLeave: !!item.is_leave })));
    }).catch(() => { });
  }, []);

  /* Pre-fill logic */
  useEffect(() => {
    if (!initialJob) return;
    form.setFieldsValue(mapJobToFormValues(initialJob));
    const docs = partitionDocuments(initialJob.documents || [], initialJob.name_of_executive);
    setLpoFiles(docs.lpoFiles);
    setInvoiceFiles(docs.invoiceFiles);
    setHblFiles(docs.hblFiles);
    setHcsFiles(docs.hcsFiles);
    setEdFiles(docs.edFiles);
    setPreAlertFiles(docs.preAlertFiles);
    setAgentDebitCreditFiles(docs.agentDebitCreditFiles || []);
    setReleaseOrderFiles(docs.releaseOrderFiles);
    setBocFiles(docs.bocFiles);
    setHaulageCostFiles(docs.haulageCostFiles);
    setHaulierNoteFiles(docs.haulierNoteFiles);
    setLoadListFiles(docs.loadListFiles);
    setAttachments(docs.attachments);
    setExecutiveDocuments(docs.executiveDocuments || []);
    setSalesExecutiveFiles(docs.salesExecutiveFiles || []);
    setOtherCharges(initialJob.approval_details?.other_charges || []);
    setOtherChargesRemarks(initialJob.approval_details?.other_charges_remarks || "");
    setRemarks(initialJob.general_remarks || []);

    form.setFieldsValue({
      afsys_job_no: ad.afsys_job_no,
      booking_vessel: ad.booking_vessel,
      booking_voyage: ad.booking_voyage,
      booking_ref_no: ad.booking_ref_no,
      booking_remarks: ad.booking_remarks,
      cnf_remarks: ad.cnf_remarks,
      other_charges_remarks: ad.other_charges_remarks || "",
      cs_hod: initialJob.cs_hod ? String(initialJob.cs_hod) : null,
      is_lpo_required: normalizeBoolean(initialJob.is_lpo_required, true),
      is_invoice_required: normalizeBoolean(initialJob.is_invoice_required, true),
      is_pre_alert_required: normalizeBoolean(initialJob.is_pre_alert_required, true),
      is_boc_required: normalizeBoolean(initialJob.is_boc_required, true),
      is_agent_debit_credit_required: normalizeBoolean(initialJob.is_agent_debit_credit_required, false),
      is_cs_hod_required: normalizeBoolean(initialJob.is_cs_hod_required, true),
      vessel_eta: ad.vessel_eta ? dayjs(ad.vessel_eta) : null,
      vsl_initial_eta: initialJob.vsl_initial_eta ? dayjs(initialJob.vsl_initial_eta) : null,
      vsl_latest_eta: initialJob.vsl_latest_eta ? dayjs(initialJob.vsl_latest_eta) : null,
      vsl_etd: initialJob.vsl_etd ? dayjs(initialJob.vsl_etd) : null,
      pod_eta: initialJob.pod_eta ? dayjs(initialJob.pod_eta) : null,
      ll_cut_off_datetime: ad.ll_cut_off_datetime ? dayjs(ad.ll_cut_off_datetime).tz("Asia/Dubai") : null,
      si_cut_off_date: (() => {
        const d = ad.si_cut_off_date;
        const t = ad.si_cut_off_time;
        if (!d) return null;
        return t ? dayjs.tz(`${d} ${t}`, "Asia/Dubai") : dayjs.tz(d, "Asia/Dubai");
      })(),
    });

    // Liner / Cross Trade: a Yes/No slot that already has files opens on Yes (see yesWhereFilesExist)
    const isLinerJob = initialJob.job_type === "LINER";
    if (isLinerJob) form.setFieldsValue({
      ed_selection: initialJob.ed_selection === "YES",
      is_release_order_required: normalizeBoolean(initialJob.is_release_order_required),
    });
    if (isLinerJob || isCrossTradeJob(initialJob)) {
      form.setFieldsValue(yesWhereFilesExist(docs, {
        is_lpo_required: "lpoFiles",
        is_invoice_required: "invoiceFiles",
        is_pre_alert_required: "preAlertFiles",
        ...(isLinerJob && { ed_selection: "edFiles", is_release_order_required: "releaseOrderFiles" }),
        ...(!isLinerJob && {
          is_boc_required: "bocFiles",
          is_agent_debit_credit_required: "agentDebitCreditFiles",
        }),
      }));
    }
  }, [initialJob, form, ad]);

  const openPreview = (filesArray, idx) => {
    const urls = filesArray.map((f) => f.url || f.file_url).filter(Boolean);
    if (!urls.length) return;
    setPreviewUrls(urls);
    setPreviewIndex(Math.max(0, Math.min(idx, urls.length - 1)));
    setPreviewVisible(true);
  };

  /* ── Upload all pending (queued) files before save/approve/reject ── */
  const uploadAllPending = async () => {
    if (!id) {
      throw new Error("Job ID missing - cannot upload pending documents");
    }

    const uploadOne = async (file) => {
      if (!file || !file._localFile || !file.doc_type || !file.category) {
        throw new Error(`Missing file data for ${file?.name || file?.file_name || "unknown file"}`);
      }
      const formData = new FormData();
      formData.append("file", file._localFile);
      formData.append("doc_type", file.doc_type);
      formData.append("category", file.category);
      const res = await apiClient.post(`/liner/sales-input/${id}/upload-document/`, formData, { headers: { "Content-Type": "multipart/form-data" } });
      if (res.data.status === "success") {
        const d = res.data.data;
        return { id: d.id, name: d.file_name, file_name: d.file_name, url: d.file_url, file_url: d.file_url, doc_type: file.doc_type, category: file.category, remarks: file.remarks || "", created_at: d.created_at, is_cs_hod_approved: d.is_cs_hod_approved, stage_uploaded: d.stage_uploaded, uploaded_by_user: user?.id, uploaded_by_user_name: d.uploaded_by_user_name || "Me" };
      }
      throw new Error(res.data.message || "Upload failed");
    };

    const resolve = async (arr) =>
      Promise.all((arr || []).map((f) => (f?.pending ? uploadOne(f) : Promise.resolve(f))));

    const [newRO, newBoc, newHaulage, newLL, newLpo, newInv, newHbl, newHcs, newEd, newPreAlert, newHN, newAttach, newAgentDC] =
      await Promise.all([
        resolve(releaseOrderFiles), resolve(bocFiles), resolve(haulageCostFiles),
        resolve(loadListFiles), resolve(lpoFiles), resolve(invoiceFiles),
        resolve(hblFiles), resolve(hcsFiles), resolve(edFiles),
        resolve(preAlertFiles), resolve(haulierNoteFiles), resolve(attachments),
        resolve(agentDebitCreditFiles),
      ]);

    setReleaseOrderFiles(newRO); setBocFiles(newBoc); setHaulageCostFiles(newHaulage);
    setLoadListFiles(newLL); setLpoFiles(newLpo); setInvoiceFiles(newInv);
    setHblFiles(newHbl); setHcsFiles(newHcs); setEdFiles(newEd);
    setPreAlertFiles(newPreAlert); setHaulierNoteFiles(newHN); setAttachments(newAttach);
    setAgentDebitCreditFiles(newAgentDC);

    return {
      releaseOrderFiles: newRO, bocFiles: newBoc, haulageCostFiles: newHaulage,
      loadListFiles: newLL, lpoFiles: newLpo, invoiceFiles: newInv,
      hblFiles: newHbl, hcsFiles: newHcs, edFiles: newEd,
      preAlertFiles: newPreAlert, haulierNoteFiles: newHN, attachments: newAttach,
      agentDebitCreditFiles: newAgentDC,
    };
  };

  const buildDocPayload = (d) => {
    const dm = (arr, docType, category) =>
      (arr || []).map((f) => ({ id: f.id, doc_type: docType, category, file_url: f.url || f.file_url, file_name: f.file_name || f.name, remarks: f.remarks || "" }));
    return [
      ...dm(d.releaseOrderFiles, "Release Order", "booking"),
      ...dm(d.bocFiles, "BOC", "booking"),
      ...dm(d.haulageCostFiles, "Haulage Cost", "booking"),
      ...dm(d.haulierNoteFiles, "Haulage Note", "booking"),
      ...dm(d.loadListFiles, "Load List", "booking"),
      ...dm(d.lpoFiles, "LPO", "financial"),
      ...dm(d.invoiceFiles, "Invoice", "financial"),
      ...dm(d.hblFiles, "HBL", "financial"),
      ...dm(d.hcsFiles, "HCS", "financial"),
      ...dm(d.edFiles, "ED", "financial"),
      ...dm(d.preAlertFiles, "PRE-ALERT", "financial"),
      ...dm(d.agentDebitCreditFiles, "Agent Debit/Credit Note", "financial"),
      ...(d.attachments || []).map(f => ({ ...f, doc_type: f.doc_type || "Attachment", category: f.category || "attachments" })),
    ];
  };
  const withExecutiveDocs = (resolved) => ({
    ...resolved,
    attachments: [...(resolved?.attachments || []), ...executiveDocs].filter((doc, idx, arr) => {
      if (!doc) return false;
      if (doc.id == null) return true;
      return idx === arr.findIndex((d) => d?.id === doc.id);
    }),
  });

  // Sent for Cross Trade and Liner; Forwarding/Others' payloads stay unchanged
  const crossTradeRequirementFlags = () => (isCrossTrade ? {
    is_lpo_required: lpoToggle,
    is_invoice_required: invoiceToggle,
    is_cs_hod_required: csHodFlag,
    is_pre_alert_required: preAlertToggle,
    is_boc_required: isBOCReqCT,
    is_agent_debit_credit_required: agentDebitCreditToggle,
  } : isLiner ? {
    is_lpo_required: lpoToggle,
    is_invoice_required: invoiceToggle,
    is_cs_hod_required: csHodFlag,
    is_pre_alert_required: preAlertToggle,
    ...releaseOrderAnswer(savedRO, isROReqCT),
    // ED Yes/No only when CS can see the ED slot, so CNF's choice is never overwritten unseen
    ...(!hideCnfDetailsCard && { ed_selection: edToggle ? "YES" : "NO" }),
  } : {});

  const handleAction = async (action) => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    if (action === "Rejected") {
      if (forwardingRejectDisabled) { message.warning(rejectHint); return; }
      // Show rejection modal instead of directly rejecting
      setRejectionModalVisible(true);
      setRejectionRemarks("");
      return;
    }

    // For Approval - proceed normally
    if (throttle.current) return;
    // Cross Trade with CS HOD = No: no CS HOD is selected or sent
    const csHodValue = csHodRequired ? form.getFieldValue("cs_hod") : null;

    if (action === "Approved") {
      const missing = [];
      if (releaseOrderMissing) missing.push("Release Order");
      if (lpoRequired && !lpoFiles.length) missing.push("LPO");
      if (invoiceRequired && !invoiceFiles.length) missing.push("Invoice");
      if (csHodRequired && !csHodValue && !csHodOptional) missing.push("CS HOD");
      if (isCrossTrade && agentDebitCreditToggle && !agentDebitCreditFiles.length) missing.push("Agent Debit/Credit Note");
      if (missing.length) { message.error(`Required: ${missing.join(", ")}`); return; }
    }

    throttle.current = true;
    setLoading(true);
    try {
      const confirmed = await confirmAction("approve", setLoading, {
        title: "Submit documents & approve?",
        content: "The documents will be submitted and the job will move to the next step.",
        okText: "Yes, submit",
      });
      if (!confirmed) return;
      const resolved = await uploadAllPending();

      const payload = {
        action,
        cs_hod: csHodValue ? String(csHodValue) : null,
        ...crossTradeRequirementFlags(),
        ...containerRowsPayload(),
        general_remarks: remarks,
        booking_vessel: form.getFieldValue("booking_vessel"),
        booking_voyage: form.getFieldValue("booking_voyage"),
        booking_ref_no: form.getFieldValue("booking_ref_no"),
        booking_remarks: form.getFieldValue("booking_remarks"),
        vsl_initial_eta: form.getFieldValue("vsl_initial_eta") ? form.getFieldValue("vsl_initial_eta").format("YYYY-MM-DD") : null,
        vsl_latest_eta: form.getFieldValue("vsl_latest_eta") ? form.getFieldValue("vsl_latest_eta").format("YYYY-MM-DD") : null,
        vsl_etd: form.getFieldValue("vsl_etd") ? form.getFieldValue("vsl_etd").format("YYYY-MM-DD") : null,
        pod_eta: form.getFieldValue("pod_eta") ? form.getFieldValue("pod_eta").format("YYYY-MM-DD") : null,
        documents: buildDocPayload(withExecutiveDocs(resolved)),
        ...(canEditPlacement && { transportation_rows: buildTransportationRows(form.getFieldsValue()) }),
        approval_details: {
          afsys_job_no: form.getFieldValue("afsys_job_no"),
          booking_vessel: form.getFieldValue("booking_vessel"),
          booking_voyage: form.getFieldValue("booking_voyage"),
          vessel_eta: form.getFieldValue("vessel_eta") ? form.getFieldValue("vessel_eta").format("YYYY-MM-DD") : null,
          booking_ref_no: form.getFieldValue("booking_ref_no"),
          ll_cut_off_datetime: form.getFieldValue("ll_cut_off_datetime") ? form.getFieldValue("ll_cut_off_datetime").format("YYYY-MM-DD HH:mm") : null,
          si_cut_off_date: form.getFieldValue("si_cut_off_date") ? form.getFieldValue("si_cut_off_date").tz("Asia/Dubai").format("YYYY-MM-DD") : null,
          si_cut_off_time: form.getFieldValue("si_cut_off_date") ? form.getFieldValue("si_cut_off_date").tz("Asia/Dubai").format("HH:mm") : null,
          booking_remarks: form.getFieldValue("booking_remarks"),
          cnf_remarks: form.getFieldValue("cnf_remarks"),
          other_charges_remarks: form.getFieldValue("other_charges_remarks") || "",
        },
      };

      const endpoint = `/liner/sales-input/${id}/approve/`;
      const res = await apiClient.post(endpoint, withActingRole(payload, ACTING_ROLES.CS_TEAM));
      if (res.data.status === "success") { message.success(res.data.message || `${action} successfully`); setTimeout(() => navigate("/"), 1500); }
      else { message.error(res.data.message || "Action failed"); }
    } catch (err) { message.error(err.response?.data?.message || "Something went wrong"); }
    finally { throttle.current = false; setLoading(false); }
  };

  // Handle rejection confirmation from modal
  const handleConfirmRejection = async () => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    if (!rejectionRemarks.trim()) {
      message.error("Please enter rejection remarks");
      return;
    }

    if (throttle.current) return;
    throttle.current = true;
    setRejectionLoading(true);

    try {
      if (!(await confirmAction("reject", setRejectionLoading))) return;
      const endpoint = `/liner/sales-input/${id}/reject/`;
      const payload = withActingRole({
        remarks: rejectionRemarks
      }, ACTING_ROLES.CS_TEAM);

      const res = await apiClient.post(endpoint, payload);
      if (res.data.status === "success") {
        message.success(res.data.message || "Job rejected successfully");
        setRejectionModalVisible(false);
        setTimeout(() => navigate("/"), 1500);
      }
      else { message.error(res.data.message || "Rejection failed"); }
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
    if (isLiner && !savesDetailsOnly && releaseOrderFileMissing(savedRO, isROReqCT, releaseOrderFiles)) {
      message.error(RELEASE_ORDER_FILE_MISSING);
      return;
    }
    if (throttle.current) return;
    throttle.current = true;
    setLoading(true);
    try {
      if (!(await confirmAction("save", setLoading))) return;
      const resolved = await uploadAllPending();
      const payload = {
        general_remarks: remarks,
        ...(!savesDetailsOnly && {
          cs_hod: csHodRequired && form.getFieldValue("cs_hod") ? String(form.getFieldValue("cs_hod")) : null,
          ...crossTradeRequirementFlags(),
          documents: buildDocPayload(withExecutiveDocs(resolved)),
        }),
        ...containerRowsPayload(),
        booking_vessel: form.getFieldValue("booking_vessel"),
        booking_voyage: form.getFieldValue("booking_voyage"),
        booking_ref_no: form.getFieldValue("booking_ref_no"),
        booking_remarks: form.getFieldValue("booking_remarks"),
        vsl_initial_eta: form.getFieldValue("vsl_initial_eta") ? form.getFieldValue("vsl_initial_eta").format("YYYY-MM-DD") : null,
        vsl_latest_eta: form.getFieldValue("vsl_latest_eta") ? form.getFieldValue("vsl_latest_eta").format("YYYY-MM-DD") : null,
        vsl_etd: form.getFieldValue("vsl_etd") ? form.getFieldValue("vsl_etd").format("YYYY-MM-DD") : null,
        pod_eta: form.getFieldValue("pod_eta") ? form.getFieldValue("pod_eta").format("YYYY-MM-DD") : null,
        ...(canEditPlacement && { transportation_rows: buildTransportationRows(form.getFieldsValue()) }),
        approval_details: {
          afsys_job_no: form.getFieldValue("afsys_job_no"),
          booking_vessel: form.getFieldValue("booking_vessel"),
          booking_voyage: form.getFieldValue("booking_voyage"),
          vessel_eta: form.getFieldValue("vessel_eta") ? form.getFieldValue("vessel_eta").format("YYYY-MM-DD") : null,
          booking_ref_no: form.getFieldValue("booking_ref_no"),
          ll_cut_off_datetime: form.getFieldValue("ll_cut_off_datetime") ? form.getFieldValue("ll_cut_off_datetime").format("YYYY-MM-DD HH:mm") : null,
          si_cut_off_date: form.getFieldValue("si_cut_off_date") ? form.getFieldValue("si_cut_off_date").tz("Asia/Dubai").format("YYYY-MM-DD") : null,
          si_cut_off_time: form.getFieldValue("si_cut_off_date") ? form.getFieldValue("si_cut_off_date").tz("Asia/Dubai").format("HH:mm") : null,
          booking_remarks: form.getFieldValue("booking_remarks"),
          cnf_remarks: form.getFieldValue("cnf_remarks"),
          other_charges_remarks: form.getFieldValue("other_charges_remarks") || "",
        },
      };
      const res = await apiClient.patch(`/liner/sales-input/${id}/`, withActingRole(payload, ACTING_ROLES.CS_TEAM));
      if (res.data.status === "success" || res.status === 200 || res.status === 201) {
        message.success(res.data.message || "Saved successfully");
        if (isLiner && !savesDetailsOnly) setSavedRO(isROReqCT);
        setSavedDocIds(new Set(Object.values(resolved).flat()
          .filter((f) => !(rejectedToCs && isCsOwnedDoc(f?.doc_type)))
          .map((f) => f?.id).filter(Boolean)));
        if (canEditContainerRows) {
          // New rows need their saved ids, or the next Save would create them a second time.
          try {
            const fresh = await apiClient.get(`/liner/sales-input/${id}/`);
            const rows = fresh.data?.data?.container_details;
            if (Array.isArray(rows)) {
              form.setFieldsValue({ containerRows: mapJobToFormValues(fresh.data.data).containerRows });
              setEditingContainerIds(new Set());
            }
          } catch { /* the rows were saved; a reload of the page shows them */ }
        }
      } else {
        message.error(res.data.message || "Save failed");
      }
    } catch (err) {
      message.error(err.response?.data?.message || "Save failed");
    } finally {
      throttle.current = false;
      setLoading(false);
    }
  };

  return (
      <div style={{ padding: "10px 20px 20px 20px", backgroundColor: "#eff8ff", minHeight: "100vh" }}>
        <Spin spinning={loading}>
          <CsPreSubmitDeleteContext.Provider value={csPreSubmitDelete}>
          <JobCompletedLockContext.Provider value={jobCompleted || savesDetailsOnly}>
          <Form form={form} layout="vertical">
            {savesDetailsOnly && (
              <Alert type="info" showIcon style={{ marginBottom: 12 }} title="This job is with the CS HOD. You can save details only." />
            )}
            {withCnfForLoadList && (
              <Alert type="info" showIcon style={{ marginBottom: 12 }} title={WITH_CNF_HINT} />
            )}

            {/* EXPORT DETAILS */}
            <Card className={Styles.card} bordered title={<CardHeader icon="basil:document-solid" title="EXPORT DETAILS" open={open.export} onToggle={() => toggle("export")} />}>
              <div style={{ display: open.export ? "block" : "none" }}>
                <div style={{ marginBottom: 12 }}>
                  <Tag color="success" icon={<CheckCircleOutlined />}>Sales HOD Approved</Tag>
                  {(isLiner || isForwarding) && isJobRejected(initialJob) && <RejectionReasonBox jobData={initialJob} style={{ marginTop: 8 }} />}
                </div>
                <Row gutter={[16, 8]}>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Number" name="export_number"><Input placeholder="Export Number" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Created Date" name="export_created_date"><Input placeholder="Export Created Date" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Customer Name" name="customer_name"><Input placeholder="Customer Name" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Carrier Name" name="carrier_name"><Input placeholder="Carrier Name" disabled variant="filled" /></Form.Item></Col>
                  {/* <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Status"><Tag color="cyan" style={{ fontWeight: 'bold' }}>{(initialJob?.status || "DRAFT").toUpperCase()}</Tag></Form.Item></Col> */}
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Contact PIC" name="contact_pic"><Input placeholder="Contact PIC" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Phone No" name="phone_no"><Input placeholder="Phone No" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Email" name="email"><Input placeholder="Email" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Commodity" name="commodity"><Input placeholder="Commodity" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Created By" name="created_by_name"><Input placeholder="Export Created By" disabled variant="filled" /></Form.Item></Col>
                </Row>
              </div>
            </Card>

            {/* CONTAINER DETAILS */}
            <Card className={Styles.card} bordered title={<CardHeader icon="octicon:container-24" title="CONTAINER DETAILS" open={open.container} onToggle={() => toggle("container")} />}>
              <div style={{ display: open.container ? "block" : "none" }}>
                <Form.List name="containerRows">
                  {(fields, { add, remove }) => fields.map(({ key, name, ...rest }) => {
                    const rowLocked = isContainerRowLocked(name);
                    const rowId = containerRowId(name);
                    return (
                    <Row gutter={16} key={key}>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "equipment_type"]} label="Equipment Type" rules={canEditContainerRows ? [{ required: true }] : undefined}><EquipmentTypeSelect disabled={rowLocked} /></Form.Item></Col>
                      <Col xs={24} md={canEditContainerRows ? 3 : 4}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quantity"]} label="Qty"><Input placeholder="Qty" disabled={rowLocked} variant={rowLocked ? "filled" : "outlined"} /></Form.Item></Col>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "category"]} label="Category"><CategorySelect disabled={rowLocked} /></Form.Item></Col>
                      <Col xs={24} md={canEditContainerRows ? 4 : 5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quote"]} label="Quote"><TextArea placeholder="Quote" disabled={rowLocked} variant={rowLocked ? "filled" : "outlined"} autoSize={{ minRows: 1 }} /></Form.Item></Col>
                      <Col xs={24} md={canEditContainerRows ? 4 : 5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "cost"]} label="Cost"><TextArea placeholder="Cost" disabled={rowLocked} variant={rowLocked ? "filled" : "outlined"} autoSize={{ minRows: 1 }} /></Form.Item></Col>
                      {canEditContainerRows && (
                        <Col xs={24} md={3}>
                          <Form.Item className={Styles.formLabel} label=" ">
                            <Space size={8} wrap={false}>
                              <Button danger title="Delete" disabled={fields.length <= 1 || !!rowId} icon={<DeleteOutlined />} onClick={() => remove(name)} />
                              <Button type="primary" title="Add" icon={<PlusOutlined />} onClick={() => add()} />
                              {!!rowId && (
                                editingContainerIds.has(rowId)
                                  ? <Button type="primary" title="Done" icon={<CheckOutlined />} onClick={() => finishContainerRowEdit(name)} />
                                  : <Button title="Edit" icon={<EditOutlined />} onClick={() => setContainerRowEditing(rowId, true)} />
                              )}
                            </Space>
                          </Form.Item>
                        </Col>
                      )}
                    </Row>
                    );
                  })}
                </Form.List>
                <Row gutter={16} style={{ marginTop: 8 }}>
                  <Col xs={24}>
                    {/* Liner: editable for CS while the container rows are */}
                    {canEditContainerRows ? (
                      <Form.Item className={Styles.formLabel} label="Other Charges" name="other_charges_remarks">
                        {/* opens with the rows' Edit button: locked until a container row is being edited */}
                        <Input.TextArea className={Styles.textAreaField} placeholder="Enter any additional charges or fees" autoSize={{ minRows: 2 }} disabled={editingContainerIds.size === 0} variant={editingContainerIds.size === 0 ? "filled" : "outlined"} />
                      </Form.Item>
                    ) : (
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
                    )}
                  </Col>
                </Row>
              </div>
            </Card>

            {/* OTHER DETAILS */}
            <Card className={Styles.card} bordered title={<CardHeader icon="mingcute:ship-fill" title="OTHER DETAILS" open={open.otherDetails} onToggle={() => toggle("otherDetails")} />}>
              <div style={{ display: open.otherDetails ? "block" : "none" }}>
                <Row gutter={16}>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Port Of Loading" name="port_of_loading"><Input placeholder="Port of Loading" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Port Of Discharge" name="port_of_discharge"><Input placeholder="Port of Discharge" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Final Port Of Discharge" name="final_pod"><Input placeholder="Final Port of Discharge" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Terms of Shipment" name="terms_of_shipment"><Input placeholder="Terms of Shipment" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Haulier Code" name="haulier_code"><Input placeholder="Haulier Code" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Special Instruction if Any" name="special_instructions"><TextArea placeholder="Special Instructions" className={Styles.textAreaField} disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>
                  {/* Cross Trade Remarks hidden: the Remarks box is no longer on Sales Input, so CS doesn't show it either */}
                  {/* {isCrossTrade && <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Remarks"><TextArea className={Styles.textAreaField} placeholder="Remarks" value={getShipmentRemarks(initialJob)} disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>} */}
                  <Col xs={24} md={12}><Form.Item label="Executive Documents" className={Styles.formLabel}><FileChipList files={executiveDocs} disabled onPreview={(i) => openPreview(executiveDocs, i)} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Executive" name="name_of_executive"><Input placeholder="Sales Executive" disabled variant="filled" /></Form.Item></Col>
                  {/* Sales HOD picked at Sales Input, read-only (not a form field, so Save / Approve send the same values as before) */}
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Sales HOD"><Input placeholder="Sales HOD" value={initialJob?.sales_hod || ""} disabled variant="filled" /></Form.Item></Col>
                </Row>
                <Row gutter={16} style={{ marginTop: 8 }}>
                  {/* Liner: shown only when HBL was ticked at creation */}
                  {(!isLiner || hblSelected) && <Col xs={12} md={6}><Form.Item name="hbl" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>{hblLabel}</span></Checkbox></Form.Item></Col>}
                  <Col xs={12} md={6}><Form.Item name="fac" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>HCS</span></Checkbox></Form.Item></Col>
                  <Col xs={12} md={6}><Form.Item name="documentation" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Documentation</span></Checkbox></Form.Item></Col>
                  {/* Cross Trade has no transportation: hidden, but kept mounted so the saved value is unchanged */}
                  <Col xs={12} md={6} style={isCrossTrade ? { display: "none" } : undefined}><Form.Item name="transportation" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Transportation</span></Checkbox></Form.Item></Col>
                </Row>
              </div>
            </Card>

            {/* PLACEMENT DETAILS — hidden for Cross Trade or when Sales didn't tick Transportation, kept mounted so the saved rows are unchanged */}
            <Card style={isCrossTrade || !transportationSelected ? { display: "none" } : undefined} className={Styles.card} bordered title={<CardHeader icon="hugeicons:delivery-truck-02" title="PLACEMENT DETAILS" open={open.placement} onToggle={() => toggle("placement")} />}>
              <div style={{ display: open.placement ? "block" : "none" }}>
                <Form.List name="placementRows">
                  {(fields) => fields.map(({ key, name, ...restField }) => (
                    <Row key={key} gutter={16} align="middle">
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "equipment_type"]} label="Equipment Type"><EquipmentTypeSelect disabled /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "no_of_containers"]} label="Volume"><InputNumber placeholder="Qty" precision={0} min={0} style={{ width: "100%" }} disabled variant="filled" /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "category"]} label="Category"><CategorySelect disabled /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "placement_time"]} label="Date/Time"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime format="DD-MM-YYYY HH:mm" disabled={placementLocked} /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "pickup_location"]} label="Pickup/Delivery"><Input placeholder="Pickup/Delivery" disabled={placementLocked} variant={placementLocked ? "filled" : "outlined"} /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "special_remarks"]} label="Remarks"><TextArea placeholder="Remarks" disabled={placementLocked} variant={placementLocked ? "filled" : "outlined"} autoSize={{ minRows: 1 }} /></Form.Item></Col>
                    </Row>
                  ))}
                </Form.List>
              </div>
            </Card>

            {/* BOOKING DETAILS (TECHNICAL) */}
            <Card className={Styles.card} bordered title={<CardHeader icon="fluent:box-24-filled" title="BOOKING DETAILS " open={open.booking} onToggle={() => toggle("booking")} />}>
              <div style={{ display: open.booking ? "block" : "none" }}>
                <Row gutter={[16, 8]}>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="AFSYS Job No." name="afsys_job_no"><Input placeholder="AFSYS Job No." disabled={!canEditBookingTechnical} variant={canEditBookingTechnical ? "outlined" : "filled"} /></Form.Item></Col>
                  {/* Vessel & Voyage stay open alongside the ETA fields — the carrier keeps changing them after the booking is confirmed. */}
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Vessel" name="booking_vessel"><Input placeholder="Booking Vessel" disabled={false} variant="outlined" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Voyage" name="booking_voyage"><Input placeholder="Booking Voyage" disabled={false} variant="outlined" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Vessel ETA Date" name="vessel_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled={!canEditBookingTechnical} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Release ETA" name="vsl_initial_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled={!canEditBookingTechnical} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label={isLiner ? "Actual ETA" : "Latest ETA"} name="vsl_latest_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled={false} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="ETD" name="vsl_etd"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled={false} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="POD ETA" name="pod_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled={false} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Reference No./ BL No." name="booking_ref_no"><Input placeholder="Booking Reference No./ BL No." disabled={!canEditBookingTechnical} variant={canEditBookingTechnical ? "outlined" : "filled"} /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Load List Cut-Off Date & Time" name="ll_cut_off_datetime"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime style={{ width: "100%" }} disabled={false} format="DD-MM-YYYY HH:mm" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="SI Cut-Off Date & Time" name="si_cut_off_date"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime style={{ width: "100%" }} disabled={false} format="DD-MM-YYYY HH:mm" /></Form.Item></Col>
                  <Col xs={24} md={24}><Form.Item className={Styles.formLabel} label="Booking Remarks" name="booking_remarks"><TextArea placeholder="Booking Remarks" disabled={!canEditBookingTechnical} variant={canEditBookingTechnical ? "outlined" : "filled"} autoSize={{ minRows: 2 }} /></Form.Item></Col>
                </Row>
                {!isCrossTrade && !isLiner && <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
                  <Col xs={24} md={12}><Form.Item label={<span>Release Order(s) {isForwarding && isROReqCT && <span style={{ color: "#ff4d4f" }}>*</span>}</span>} className={Styles.formLabel}><DocUploadField label="Release Order" files={releaseOrderFiles} setFiles={setReleaseOrderFiles} salesInputId={id} docType="Release Order" category="booking" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={canEditBookingTechnical} disabled={!isForwarding && !canEditBookingTechnical} /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item label="BOC Attachment" className={Styles.formLabel}><DocUploadField label="BOC" files={bocFiles} setFiles={setBocFiles} salesInputId={id} docType="BOC" category="booking" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!canEditBocAttachment} /></Form.Item></Col>
                </Row>}


                {isLiner && (
                  <Gate title="Release Order & BOC" description="Release Order Yes/No is shared with the CNF Team. BOC Yes/No is set on the CS Update stage. Uploads open when the answer is Yes.">
                    <DocSlot
                      label={<span>Release Order(s) {isROReqCT && <span style={{ color: "#ff4d4f" }}>*</span>}</span>}
                      rule={isROReqCT ? "required" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch name="is_release_order_required" disabled={savesDetailsOnly || jobCompleted} hasFiles={releaseOrderFiles.length > 0} /> }}
                      hint={!isROReqCT ? "Not needed. Choose Yes to upload." : releaseOrderFiles.length ? YES_LOCKED_HINT : null}
                    >
                      <DocUploadField label="Release Order" files={releaseOrderFiles} setFiles={setReleaseOrderFiles} salesInputId={id} docType="Release Order" category="booking" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={canEditBookingTechnical} disabled={!isROReqCT} />
                    </DocSlot>
                    <DocSlot
                      label="BOC Attachment"
                      rule={isBOCReqCT ? "required" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch value={isBOCReqCT} /> }}
                      hint={!isBOCReqCT ? "Not needed." : null}
                    >
                      <DocUploadField label="BOC" files={bocFiles} setFiles={setBocFiles} salesInputId={id} docType="BOC" category="booking" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!canEditBocAttachment || !isBOCReqCT} />
                    </DocSlot>
                  </Gate>
                )}
              </div>
            </Card>

            {/* CNF DETAILS — hidden from CS until CNF hands over */}
            {!hideCnfDetailsCard && (
              <Card className={Styles.card} bordered title={<CardHeader icon="mdi:file-document-multiple-outline" title="CNF DETAILS" open={open.cnfDetails} onToggle={() => toggle("cnfDetails")} />}>
                <div style={{ display: open.cnfDetails ? "block" : "none" }}>
                  <Row gutter={[16, 16]}>
                    <Col xs={24} md={12}><Form.Item label="Haulage Cost Sheet" className={Styles.formLabel}><FileChipList files={haulageCostFiles} disabled onPreview={(i) => openPreview(haulageCostFiles, i)} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                    <Col xs={24} md={12}><Form.Item label="Haulier Note" className={Styles.formLabel}><FileChipList files={haulierNoteFiles} disabled onPreview={(i) => openPreview(haulierNoteFiles, i)} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                    <Col xs={24} md={12}><Form.Item label={loadListLabel} className={Styles.formLabel}><FileChipList files={loadListFiles} disabled onPreview={(i) => openPreview(loadListFiles, i)} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                    <Col xs={24} md={12}>
                      {isLiner ? (
                        <DocSlot
                          label="ED"
                          rule={edToggle ? "optional" : "notRequired"}
                          toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="ed_selection" hasFiles={edFiles.length > 0} /> }}
                          hint={!edToggle ? "Not needed. Choose Yes to upload." : edFiles.length ? YES_LOCKED_HINT : "Optional — you can submit without uploading."}
                        >
                          <DocUploadField ownerOnlyDelete label="ED" files={edFiles} setFiles={setEdFiles} salesInputId={id} docType="ED" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!edToggle} />
                        </DocSlot>
                      ) : (
                        <Form.Item label="ED" className={Styles.formLabel}><DocUploadField ownerOnlyDelete label="ED" files={edFiles} setFiles={setEdFiles} salesInputId={id} docType="ED" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} /></Form.Item>
                      )}
                    </Col>
                    <Col xs={24} md={24}><Form.Item label="CNF Remarks" name="cnf_remarks" className={Styles.formLabel}><TextArea placeholder="CNF Remarks" disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>
                  </Row>
                </div>
              </Card>
            )}

            {/* DOCUMENTS (ACTIONABLE) — Cross Trade uses the Cross Trade Documents section below */}
            {!isCrossTrade && !isLiner && !withCnfForLoadList && <Card className={Styles.card} bordered title={<CardHeader icon="mdi:file-document-outline" title="DOCUMENTS" open={open.documents} onToggle={() => toggle("documents")} />}>
              <div style={{ display: open.documents ? "block" : "none" }}>
                <Row gutter={[16, 16]}>
                  <Col xs={24} md={12}><Form.Item label={<span>LPO {lpoRequired && <span style={{ color: "#ff4d4f" }}>*</span>}</span>} className={Styles.formLabel}><DocUploadField label="LPO" files={lpoFiles} setFiles={setLpoFiles} salesInputId={id} docType="LPO" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(lpoFiles)} showStatus disabled={!lpoRequired} deleteLocked={lpoInvoiceDeleteLocked} submittedAtStage={4} /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item label={<span>INVOICE {invoiceRequired && <span style={{ color: "#ff4d4f" }}>*</span>}</span>} className={Styles.formLabel}><DocUploadField label="Invoice" files={invoiceFiles} setFiles={setInvoiceFiles} salesInputId={id} docType="Invoice" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(invoiceFiles)} showStatus disabled={!invoiceRequired} deleteLocked={lpoInvoiceDeleteLocked} submittedAtStage={4} /></Form.Item></Col>
                  {/* Forwarding: HBL is always shown and uploadable, ticked by Sales or not (no asterisk).
                      Elsewhere, files uploaded before HBL was gated on the Sales selection stay visible (read-only) */}
                  {(hblOwed || hblFiles.length > 0) && <Col xs={24} md={12}><Form.Item label={hblLabel} className={Styles.formLabel} extra={!hblOwed ? NOT_SELECTED_BY_SALES : null}><DocUploadField label={hblLabel} files={hblFiles} setFiles={setHblFiles} salesInputId={id} docType="HBL" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!hblOwed} /></Form.Item></Col>}
                  {csHodRequired && <Col xs={24} md={12}><Form.Item label={<span>CS HOD <span style={{ color: "#ff4d4f" }}>*</span></span>} name="cs_hod" className={Styles.formLabel} rules={[{ required: true, message: "Required" }]}><Select placeholder="Select CS HOD" allowClear options={csHodOptions} showSearch optionFilterProp="label" optionRender={renderUserOption} labelRender={renderUserLabel(csHodOptions)} /></Form.Item></Col>}
                  <Col xs={24} md={12}><Form.Item label="HCS" className={Styles.formLabel}><DocUploadField label="HCS" files={hcsFiles} setFiles={setHcsFiles} salesInputId={id} docType="HCS" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item label="Pre-Alert" className={Styles.formLabel}><DocUploadField label="Pre-Alert" files={preAlertFiles} setFiles={setPreAlertFiles} salesInputId={id} docType="PRE-ALERT" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                </Row>
              </div>
            </Card>}

            {/* CROSS TRADE DOCUMENTS — Release Order & BOC and LPO, Invoice, CS HOD on one screen */}
            {isCrossTrade && (
              <CrossTradeDocuments open={open.crossTradeDocs} onToggle={() => toggle("crossTradeDocs")}>
                {/* Release Order / BOC Yes/No are set on the CS Update stage; shown here for reference */}
                <Gate title="Release Order & BOC" description="Release Order Yes/No is set on the CS Update stage. BOC can be switched to Yes and uploaded any time.">
                  <DocSlot label="Release Order(s)" rule={isROReqCT ? "required" : "notRequired"} toggle={{ label: "Required?", node: <RequirementSwitch value={isROReqCT} /> }} hint={!isROReqCT ? "Not needed." : null}>
                    <DocUploadField label="Release Order" files={releaseOrderFiles} setFiles={setReleaseOrderFiles} salesInputId={id} docType="Release Order" category="booking" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={canEditBookingTechnical} disabled={!canEditBookingTechnical || !isROReqCT} />
                  </DocSlot>
                  <DocSlot label="BOC Attachment" rule={isBOCReqCT ? "required" : "notRequired"} toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_boc_required" hasFiles={bocFiles.length > 0} /> }} hint={isBOCReqCT && bocFiles.length > 0 ? YES_LOCKED_HINT : !isBOCReqCT ? "Not needed. Choose Yes to upload." : null}>
                    <DocUploadField label="BOC" files={bocFiles} setFiles={setBocFiles} salesInputId={id} docType="BOC" category="booking" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!canEditBocAttachment || !isBOCReqCT} />
                  </DocSlot>
                </Gate>
                <Gate title="LPO, Invoice & CS HOD" description="CS HOD is optional. Select one if LPO or Invoice needs approval; leave it blank to skip CS HOD approval.">
                  <DocSlot
                    label="LPO"
                    rule={lpoRequired ? "required" : "notRequired"}
                    toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_lpo_required" hasFiles={lpoFiles.length > 0} /> }}
                    hint={!lpoRequired ? "Not needed. Choose Yes to upload." : !lpoFiles.length ? "Must be uploaded before you submit." : YES_LOCKED_HINT}
                    warn={lpoRequired && !lpoFiles.length}
                  >
                    <DocUploadField label="LPO" files={lpoFiles} setFiles={setLpoFiles} salesInputId={id} docType="LPO" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(lpoFiles)} showStatus disabled={!lpoRequired} deleteLocked={lpoInvoiceDeleteLocked} submittedAtStage={4} />
                  </DocSlot>
                  <DocSlot
                    label="Invoice"
                    rule={invoiceRequired ? "required" : "notRequired"}
                    toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_invoice_required" hasFiles={invoiceFiles.length > 0} /> }}
                    hint={!invoiceRequired ? "Not needed. Choose Yes to upload." : !invoiceFiles.length ? "Must be uploaded before you submit." : YES_LOCKED_HINT}
                    warn={invoiceRequired && !invoiceFiles.length}
                  >
                    <DocUploadField label="Invoice" files={invoiceFiles} setFiles={setInvoiceFiles} salesInputId={id} docType="Invoice" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(invoiceFiles)} showStatus disabled={!invoiceRequired} deleteLocked={lpoInvoiceDeleteLocked} submittedAtStage={4} />
                  </DocSlot>
                  <DocSlot
                    label="CS HOD Approval"
                    rule={csHodRequired ? (isCrossTrade ? "optional" : "required") : "notRequired"}
                    toggle={{ label: "Required?", node: <RequirementSwitch value={isCrossTrade ? csHodFlag : csHodRequired} /> }}
                    hint={csHodRequired
                      ? (isCrossTrade ? "Optional — select a CS HOD only if approval is needed." : lpoToggle || invoiceToggle ? "Required because LPO or Invoice is required." : "Required because an LPO or Invoice is uploaded.")
                      : "Not required — LPO, Invoice and Agent Debit/Credit Note are all No."}
                  >
                    {csHodRequired
                      ? <Form.Item name="cs_hod" rules={[{ required: !isCrossTrade, message: "Required" }]}><Select placeholder="Select CS HOD (optional)" disabled={savesDetailsOnly} allowClear options={csHodOptions} showSearch optionFilterProp="label" optionRender={renderUserOption} labelRender={renderUserLabel(csHodOptions)} /></Form.Item>
                      : <Typography.Text type="secondary" style={{ fontSize: 13 }}>CS HOD approval skipped.</Typography.Text>}
                  </DocSlot>
                  <DocSlot
                    label="Pre-Alert"
                    toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_pre_alert_required" hasFiles={preAlertFiles.length > 0} /> }}
                    hint={preAlertToggle && preAlertFiles.length > 0 ? YES_LOCKED_HINT : !preAlertToggle ? "Not needed. Choose Yes to upload." : "Optional — not required before submit."}
                  >
                    <DocUploadField label="Pre-Alert" files={preAlertFiles} setFiles={setPreAlertFiles} salesInputId={id} docType="PRE-ALERT" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!preAlertToggle} />
                  </DocSlot>
                  {(hblSelected || hblFiles.length > 0) && (
                    <DocSlot label={hblLabel} rule={hblSelected ? "optional" : "notRequired"} hint={hblSelected ? null : NOT_SELECTED_BY_SALES}>
                      <DocUploadField label={hblLabel} files={hblFiles} setFiles={setHblFiles} salesInputId={id} docType="HBL" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!hblSelected} />
                    </DocSlot>
                  )}
                  <DocSlot label="HCS" rule={hcsSelected ? "optional" : "notRequired"} hint={hcsSelected ? null : NOT_SELECTED_BY_SALES}>
                    <DocUploadField label="HCS" files={hcsFiles} setFiles={setHcsFiles} salesInputId={id} docType="HCS" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!hcsSelected} />
                  </DocSlot>
                  <DocSlot
                    label="Agent Debit/Credit Note"
                    rule={agentDebitCreditToggle ? "required" : "notRequired"}
                    toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_agent_debit_credit_required" hasFiles={agentDebitCreditFiles.length > 0} /> }}
                    hint={!agentDebitCreditToggle ? "Not needed. Choose Yes to upload." : !agentDebitCreditFiles.length ? "Must be uploaded before you submit." : YES_LOCKED_HINT}
                    warn={agentDebitCreditToggle && !agentDebitCreditFiles.length}
                  >
                    <DocUploadField label="Agent Debit/Credit Note" files={agentDebitCreditFiles} setFiles={setAgentDebitCreditFiles} salesInputId={id} docType="Agent Debit/Credit Note" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!agentDebitCreditToggle} />
                  </DocSlot>
                </Gate>
              </CrossTradeDocuments>
            )}

            {/* LINER DOCUMENTS — LPO, Invoice, Pre-Alert, FAC(HCS) and CS HOD, each its own Yes/No */}
            {isLiner && (
              <Card className={Styles.card} bordered title={<CardHeader icon="mdi:file-document-outline" title="DOCUMENTS" open={open.documents} onToggle={() => toggle("documents")} />}>
                <div style={{ display: open.documents ? "block" : "none" }}>
                  <Gate title="LPO, Invoice, Pre-Alert & CS HOD" description="Answer Yes or No for each document. When LPO or Invoice is Yes, select a CS HOD only if approval is needed — without one the job goes straight to Accounts.">
                    <DocSlot
                      label={<span>LPO{lpoRequired && <span style={{ color: "#ff4d4f" }}>*</span>}</span>}
                      rule={lpoRequired ? "required" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_lpo_required" hasFiles={lpoFiles.length > 0} /> }}
                      hint={!lpoRequired ? "Not needed. Choose Yes to upload." : lpoFiles.length ? YES_LOCKED_HINT : null}
                    >
                      <DocUploadField label="LPO" files={lpoFiles} setFiles={setLpoFiles} salesInputId={id} docType="LPO" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(lpoFiles)} showStatus disabled={!lpoRequired} deleteLocked={lpoInvoiceDeleteLocked} submittedAtStage={4} />
                    </DocSlot>
                    <DocSlot
                      label={<span>Invoice{invoiceRequired && <span style={{ color: "#ff4d4f" }}>*</span>}</span>}
                      rule={invoiceRequired ? "required" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_invoice_required" hasFiles={invoiceFiles.length > 0} /> }}
                      hint={!invoiceRequired ? "Not needed. Choose Yes to upload." : invoiceFiles.length ? YES_LOCKED_HINT : null}
                    >
                      <DocUploadField label="Invoice" files={invoiceFiles} setFiles={setInvoiceFiles} salesInputId={id} docType="Invoice" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(invoiceFiles)} showStatus disabled={!invoiceRequired} deleteLocked={lpoInvoiceDeleteLocked} submittedAtStage={4} />
                    </DocSlot>
                    <DocSlot
                      label="Pre-Alert"
                      toggle={{ label: "Required?", node: <RequirementSwitch disabled={savesDetailsOnly} name="is_pre_alert_required" hasFiles={preAlertFiles.length > 0} /> }}
                      hint={preAlertToggle && preAlertFiles.length > 0 ? YES_LOCKED_HINT : !preAlertToggle ? "Not needed. Choose Yes to upload." : "Optional — not required before submit."}
                    >
                      <DocUploadField label="Pre-Alert" files={preAlertFiles} setFiles={setPreAlertFiles} salesInputId={id} docType="PRE-ALERT" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!preAlertToggle} />
                    </DocSlot>
                    <DocSlot label="HCS" rule={hcsSelected ? "optional" : "notRequired"} hint={hcsSelected ? null : NOT_SELECTED_BY_SALES}>
                      <DocUploadField label="HCS" files={hcsFiles} setFiles={setHcsFiles} salesInputId={id} docType="HCS" category="financial" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} disabled={!hcsSelected} />
                    </DocSlot>
                    <DocSlot
                      label="CS HOD Approval"
                      rule={csHodRequired ? (csHodOptional ? "optional" : "required") : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch value={csHodOptional ? csHodFlag : csHodRequired} /> }}
                      hint={csHodRequired
                        ? (csHodOptional ? "Optional — select a CS HOD only if approval is needed." : lpoToggle || invoiceToggle ? "Required because LPO or Invoice is required." : "Required because an LPO or Invoice is uploaded.")
                        : "Not required — LPO and Invoice are both No."}
                    >
                      {csHodRequired
                        ? <Form.Item name="cs_hod" rules={[{ required: !csHodOptional, message: "Required" }]}><Select placeholder="Select CS HOD (optional)" disabled={savesDetailsOnly} allowClear options={csHodOptions} showSearch optionFilterProp="label" optionRender={renderUserOption} labelRender={renderUserLabel(csHodOptions)} /></Form.Item>
                        : <Typography.Text type="secondary" style={{ fontSize: 13 }}>CS HOD approval skipped.</Typography.Text>}
                    </DocSlot>
                  </Gate>
                </div>
              </Card>
            )}

            {/* ATTACHMENTS AND COMMENTS */}
            <Card className={Styles.card} bordered title={<CardHeader icon="mdi:comment-text-multiple-outline" title="ATTACHMENTS AND COMMENTS" open={open.attachments} onToggle={() => toggle("attachments")} />}>
              <div style={{ display: open.attachments ? "block" : "none" }}>
                <Row gutter={32}>
                  <Col xs={24} md={12}>
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>REMARKS</Typography.Text>
                    <div style={{ maxHeight: 300, overflowY: 'auto', marginBottom: 16 }}>
                      {remarks.map((r, i) => {
                        const isObject = typeof r === 'object' && r !== null;
                        const text = isObject ? r.text : r;
                        const authorName = isObject ? r.user_name : null;
                        const canDelete = canDeleteRemark(r);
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
                    <TextArea value={newRemark} onChange={(e) => setNewRemark(e.target.value)} placeholder="Enter your remarks here…" rows={3} style={{ marginBottom: 12 }} />
                    <Button type="primary" onClick={() => { if (newRemark.trim()) { setRemarks(p => [...p, createRemark(newRemark, user)]); setNewRemark(""); } }} icon={<PlusOutlined />}>Add Remark</Button>
                  </Col>
                  <Col xs={24} md={12}><Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>GENERAL ATTACHMENTS</Typography.Text><DocUploadField ownerOnlyDelete label="Attachment" files={attachments} setFiles={setAttachments} salesInputId={id} category="attachments" docType="Attachment" onPreview={openPreview} savedDocIds={savedDocIds} user={user} isAdmin={isAdmin} /></Col>
                </Row>
              </div>
            </Card>

            {/* APPROVAL STATUS & HISTORY */}
            <Card className={Styles.card} bordered title={<CardHeader icon="mdi:check-decagram-outline" title="APPROVAL STATUS & HISTORY" open={open.approvalStatus} onToggle={() => toggle("approvalStatus")} />}>
              <div style={{ display: open.approvalStatus ? "block" : "none" }}>
                <Table dataSource={history} columns={[
                  { title: "Stage", dataIndex: "stage" },
                  { title: "Pending With", dataIndex: "pending_with" },
                  { title: "Updated By", dataIndex: "updated_by_user_name", render: (n, r) => (<Space direction="vertical" size={0}><ScrollSafeTooltip title={r.updated_by_user_email || null}><span>{n || r.updated_by_name}</span></ScrollSafeTooltip><span style={{ fontSize: 11, color: "#6b7280" }}>{r.updated_by_department || r.updated_by_role}</span></Space>) },
                  { title: "Status", dataIndex: "status", render: (s) => (<Tag color={STATUS_COLOR[s] || STATUS_COLOR[s?.toLowerCase()] || "default"} style={{ fontWeight: 'bold', fontSize: '13px', padding: '0 10px' }}>{s?.toUpperCase()}</Tag>) },
                  { title: "Remarks", dataIndex: "remarks", width: 320, render: (value) => <RemarksCell value={value} /> },
                  { title: "Updated Date", dataIndex: "created_at", render: (d) => d ? dayjs(d).tz("Asia/Dubai").format("DD-MM-YYYY HH:mm") : "N/A" }
                ]} rowKey="id" pagination={false} size="small" scroll={{ x: 'max-content' }} />
              </div>
            </Card>

            {/* ACTION BUTTONS (BOTTOM CENTER) */}
            <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'center', gap: 16, width: '100%', paddingBottom: '40px', flexWrap: 'wrap' }}>
              {!hideCsHodActions && !jobCompleted && <Button
                size="large"
                onClick={handleSave}
                icon={<Icon icon="mdi:content-save-outline" />}
                loading={loading}
                disabled={isDocumentUploading || loading}
                style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
              >
                Save
              </Button>}
              {!isLinerCompleted && !jobCompleted && !hideCsHodActions && (
                <>
                  <Button
                    type="primary"
                    size="large"
                    onClick={() => handleAction("Approved")}
                    icon={<Icon icon="mdi:check-circle" />}
                    loading={loading}
                    disabled={savesDetailsOnly || withCnfForLoadList || isDocumentUploading || loading}
                    style={{ borderRadius: 8, height: 48, padding: "0 40px", backgroundColor: "#10b981", borderColor: "#10b981", fontSize: 16, fontWeight: '600' }}
                  >
                    Submit Documents & Approve
                  </Button>
                  <ScrollSafeTooltip title={forwardingRejectDisabled ? rejectHint : null}>
                    <Button
                      danger
                      size="large"
                      onClick={() => handleAction("Rejected")}
                      icon={<Icon icon="mdi:close-circle" />}
                      loading={rejectionLoading}
                      disabled={savesDetailsOnly || forwardingRejectDisabled || isDocumentUploading || rejectionLoading}
                      style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
                    >
                      Reject
                    </Button>
                  </ScrollSafeTooltip>
                </>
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
          </Form>
          </JobCompletedLockContext.Provider>
          </CsPreSubmitDeleteContext.Provider>
        </Spin>
        <Modal open={previewVisible} footer={null} title="Document Preview" onCancel={() => setPreviewVisible(false)} width="90%" style={{ top: 20 }} styles={{ body: { height: "87vh", padding: 0 } }} destroyOnHide>
          {previewVisible && previewUrls.length > 0 && <MultiFileViewer urls={previewUrls} defaultIndex={previewIndex} />}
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
              placeholder="Enter rejection reason"
              value={rejectionRemarks}
              onChange={(e) => setRejectionRemarks(e.target.value)}
              style={{ borderRadius: 4 }}
            />
          </div>
        </Modal>
      </div>
  );
};

/* ── wrap with guard ── */
const CsDocuments = () => (
  <ProtectedApprovalRoute routeKey="cs-documents">
    {({ jobData, user }) => <CsDocumentsPage jobData={jobData} user={user} />}
  </ProtectedApprovalRoute>
);

export default CsDocuments;
