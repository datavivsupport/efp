import { useState, useRef, useEffect, createContext, useContext, useMemo } from "react";
import { useNavigate, useParams } from "react-router";
import {
  Card, Row, Col, Typography, Tag, Table, Button,
  Input, InputNumber, Space, Spin, Modal, message, Upload, Select, Form, Checkbox, DatePicker
} from "antd";
import { Icon } from "@iconify/react";
import {
  CheckCircleOutlined, EyeOutlined,
  UploadOutlined, DeleteOutlined, PlusOutlined
} from "@ant-design/icons";
import dayjs from "../../../dayjs-config";
import ProtectedApprovalRoute from "../ProtectedApprovalRoute";
import { renderUserLabel, userOptionLabel } from "../../StatusDot";
import MultiFileViewer from "../../Viewer/MultiFileViewer";
import ScrollSafeTooltip, { RemarksCell } from "../../ScrollSafeTooltip";
import apiClient from "../../../api/apiclient";
import { EFP_HODS_URL } from "../../../utils/efpAccess";
import { uploadErrorMessage } from "../../../api/uploadError";
import { deleteDocument } from "../../../utils/documentApi";
import { mapJobToFormValues, partitionDocuments } from "../utils/formMapper";
import { getAdditionalDocs } from "../utils/additionalDocs";
import { createRemark, canDeleteRemark } from "../utils/remarksUtils";
import DocStatusTags from "../components/Common/DocStatusTags";
import UploadButtonWithLimit from "../components/Common/UploadButtonWithLimit";
import CrossTradeDocuments, { Gate, DocSlot, RequirementSwitch } from "../components/CrossTrade/CrossTradeDocuments";
import { isCrossTradeJob } from "../utils/jobContextUtils";
import { confirmAction, confirmLeave } from "../utils/confirmAction";
import { isWithinUploadLimit } from "../utils/fileSizeLimit";
import { isCnfInvolved, normalizeBoolean } from "../utils/formUtils";
import EquipmentTypeSelect from "../../SalesInput/EquipmentType";
import CategorySelect from "../../SalesInput/Category";
import Styles from "../Approval.module.css";
import { usesDraftUploads } from "../utils/draftDocs";
import { ACTING_ROLES, withActingRole } from "../utils/actingRole";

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
const UploadActivityContext = createContext(null);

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
const FileChipList = ({ files = [], color = "blue", onRemove, onPreview, onRemarkChange, disabled, user, isAdmin, additionalFiles = [], showStatus = false, lockSaved = false }) => (
  <div style={{ marginTop: 8 }}>
    {files.map((file, i) => {
      const isOwner = file.uploaded_by_user === user?.id || !file.id;
      const canEditFile = !disabled && (isAdmin || isOwner);
      const isAdditional = additionalFiles.includes(file);
      return (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px', padding: '8px', border: '1px solid #f0f0f0', borderRadius: '4px', backgroundColor: '#fafafa' }}>
          {/* Name + actions on one line; uploader and status tags wrap underneath so a narrow column never squeezes the name */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: "10px", flex: 1, minWidth: 0 }}>
              <Icon icon="famicons:document-attach" style={{ color: '#747474', flexShrink: 0, marginTop: 4 }} />
              <Typography.Text style={{ minWidth: 0, whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{file.name || file.file_name}</Typography.Text>
            </div>
            <Space size={0} style={{ flexShrink: 0 }}>
              <ScrollSafeTooltip title="Preview"><Button icon={<EyeOutlined />} type="link" size="small" disabled={false} data-preview onClick={() => onPreview(i)} /></ScrollSafeTooltip>
              {canEditFile && !(lockSaved && file.id && !file.pending && file.is_saved !== false) && <ScrollSafeTooltip title="Delete"><Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => onRemove(i)} /></ScrollSafeTooltip>}
            </Space>
          </div>
          {(file.uploaded_by_user_name || isAdditional || showStatus) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingLeft: 24 }}>
              {file.uploaded_by_user_name && (
                <Typography.Text style={{ fontSize: '12px', fontWeight: 500, color: '#4b5563', wordBreak: 'break-word' }}>({file.uploaded_by_user_name})</Typography.Text>
              )}
              <DocStatusTags file={file} isAdditional={isAdditional} showStatus={showStatus} />
            </div>
          )}
          {canEditFile ? (
            <Input size="large" className={Styles.remarkInput} placeholder="Remarks..." value={file.remarks || ""} onChange={(e) => onRemarkChange(i, e.target.value)} style={{ fontSize: '12px', marginTop: '2px', padding: "7px" }} />
          ) : (
            file.remarks && <Typography.Text type="secondary" className={Styles.remarkInput} italic style={{ fontSize: '10px', paddingLeft: '4px', whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{file.remarks}</Typography.Text>
          )}
        </div>
      );
    })}
  </div>
);

/* ── Upload field wrapper ── */
const DocUploadField = ({ label, files, setFiles, salesInputId, docType, category, onPreview, user, isAdmin, disabled = false, lockSaved = false }) => {
  const debounceTimerField = useRef(null);
  const pendingCountRef = useRef(0);
  const [uploading, setUploading] = useState(false);
  const uploadActivity = useContext(UploadActivityContext);
  const handleBeforeUpload = async (file) => {
    if (!salesInputId) { message.warning("Job ID missing — cannot upload"); return false; }
    if (!isWithinUploadLimit(file)) return false;
    if (files.length + pendingCountRef.current >= 20) { message.warning("Maximum 20 files allowed per section."); return false; }
    pendingCountRef.current += 1;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("doc_type", docType);
    formData.append("category", category);
    uploadActivity?.inc?.();
    setUploading(true);
    try {
      const res = await apiClient.post(`/liner/sales-input/${salesInputId}/upload-document/`, formData, { headers: { "Content-Type": "multipart/form-data" } });
      if (res.data.status === "success") {
        const d = res.data.data;
        setFiles((prev) => [...prev, { id: d.id, is_saved: d.is_saved, name: d.file_name, file_name: d.file_name, url: d.file_url, file_url: d.file_url, doc_type: docType, remarks: "", uploaded_by_user: user?.id, uploaded_by_user_name: d.uploaded_by_user_name || user?.get_full_name || "Me" }]);
        message.success(res.data.message || `${file.name} uploaded`);
      } else { message.error(`Upload failed: ${res.data.message || `${file.name} was rejected by the server.`}`); }
    } catch (err) { message.error(uploadErrorMessage(err)); }
    finally {
      pendingCountRef.current -= 1;
      setUploading(false);
      uploadActivity?.dec?.();
    }
    return false;
  };
  const handleRemarkChange = (index, value) => {
    if (!files?.[index]) return;
    const docId = files[index].id;
    setFiles((prev) => prev.map((f) => (f.id === docId ? { ...f, remarks: value } : f)));
    if (salesInputId && docId) {
      if (debounceTimerField.current) clearTimeout(debounceTimerField.current);
      debounceTimerField.current = setTimeout(async () => {
        try { await apiClient.patch(`/liner/sales-input/${salesInputId}/update-document-remarks/`, { doc_id: docId, remarks: value }); } catch (err) { console.error("Failed to sync remarks:", err); }
      }, 800);
    }
  };
  return (
    <Spin spinning={uploading} size="small">
      <div>
        <UploadButtonWithLimit disabled={disabled}>
          <Upload multiple showUploadList={false} beforeUpload={handleBeforeUpload} disabled={disabled}>
            <Button size="small" icon={<UploadOutlined />} style={{ fontSize: 12 }} disabled={disabled || uploading}>{files.length === 0 ? `Upload ${label}` : "Add More"}</Button>
          </Upload>
        </UploadButtonWithLimit>
        {files.length > 0 && (
          <FileChipList
            files={files}
            lockSaved={lockSaved}
            onRemove={async (i) => {
              const f = files[i];
              if (!f) return;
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
            user={user}
            isAdmin={isAdmin}
            disabled={disabled}
          />
        )}
      </div>
    </Spin>
  );
};

/* ── main page ── */
const CsHodApprovalPage = ({ jobData: initialJob, user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form] = Form.useForm();

  const isAdmin = user?.is_superuser || user?.user_type === "admin";

  // Check if there are any unapproved documents
  const hasPendingDocuments = (initialJob?.documents || []).some(d => d.is_cs_hod_approved === false);

  // Disable if job is rejected
  const isDisabled = initialJob?.status?.includes("REJECTED");

  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState({
    export: true, container: true, otherDetails: true, placement: true, booking: true, cnfDetails: true, documents: true, attachments: true, approvalStatus: true, crossTradeDocs: true
  });

  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [remarks, setRemarks] = useState([]);
  const [newRemark, setNewRemark] = useState("");
  const [otherCharges, setOtherCharges] = useState([]);
  const [otherChargesRemarks, setOtherChargesRemarks] = useState("");
  const otherChargesDisplay = otherCharges.length > 0
    ? otherCharges.join(", ")
    : otherChargesRemarks || "";
  const [attachments, setAttachments] = useState([]);
  const [executiveDocuments, setExecutiveDocuments] = useState([]);
  const [salesExecutiveFiles, setSalesExecutiveFiles] = useState([]);
  const [docs, setDocs] = useState({});
  const [csHodOptions, setCsHodOptions] = useState([]);
  const throttle = useRef(false);

  // Rejection Modal State
  const [rejectionModalVisible, setRejectionModalVisible] = useState(false);
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [rejectionLoading, setRejectionLoading] = useState(false);
  const [uploadingDocsCount, setUploadingDocsCount] = useState(0);
  const isDocumentUploading = uploadingDocsCount > 0;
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

  useEffect(() => {
    // Read-only display of the already-assigned CS HOD: fetch unscoped so the stored
    // user always resolves to a name, even if they fall outside the viewer's own group.
    apiClient.get(EFP_HODS_URL, { params: { all: true } }).then((res) => {
      const data = res.data?.results ?? res.data ?? [];
      setCsHodOptions(data.map((item) => ({ value: String(item.id), label: userOptionLabel(item), isOnLeave: !!item.is_leave })));
    }).catch(() => { });
  }, []);

  const toggle = (key) => setOpen((p) => ({ ...p, [key]: !p[key] }));

  // Cross Trade: the CS HOD sees the documents exactly as the CS team set them up
  // (same Cross Trade Documents section, read-only). Display only — Approve / Save
  // don't read any of it, so their payloads are unchanged.
  const isCrossTrade = isCrossTradeJob(initialJob);
  const hblLabel = isCrossTrade ? "BL" : "HBL"; // Cross Trade calls the HBL "BL" (display only; doc_type stays "HBL")
  const isLiner = initialJob?.job_type === "LINER";
  const loadListLabel = isLiner ? "Customer Load List" : "Load List"; // Liner calls the CNF Load List "Customer Load List" (display only)
  // CNF not part of the job (isCnfInvolved) → its card would only be empty boxes.
  // Still shown if CNF content was filed anyway, so nothing real is hidden.
  const hasCnfContent =
    ["haulageCostFiles", "haulierNoteFiles", "loadListFiles", "edFiles"].some((k) => (docs?.[k] || []).length > 0) ||
    !!String(initialJob?.approval_details?.cnf_remarks || "").trim();
  const showCnfDetails = !isCrossTrade && (isCnfInvolved(initialJob) || hasCnfContent);
  // Placement Details lists the transportation rows — same rule, kept if a row holds any data
  const hasPlacementContent = (initialJob?.transportation_rows || []).some((row) =>
    ["equipment_type", "no_of_containers", "category", "placement_time", "pickup_location", "special_remarks"]
      .some((field) => row?.[field] != null && String(row[field]).trim() !== "" && String(row[field]) !== "0"));
  const showPlacementDetails = !isCrossTrade && (normalizeBoolean(initialJob?.transportation) || hasPlacementContent);
  const ctFiles = (k) => docs?.[k] || [];
  // A flag the backend doesn't return yet falls back to "Yes if a file was uploaded"
  const ctFlag = (value, files, fallback) => (value == null ? (files.length > 0 || fallback) : normalizeBoolean(value));
  const ctRO = ctFlag(initialJob?.is_release_order_required, ctFiles("releaseOrderFiles"), false);
  const ctBOC = ctFlag(initialJob?.is_boc_required, ctFiles("bocFiles"), false);
  const ctLPO = normalizeBoolean(initialJob?.is_lpo_required, true);
  const ctInvoice = normalizeBoolean(initialJob?.is_invoice_required, true);
  const ctPreAlert = ctFlag(initialJob?.is_pre_alert_required, ctFiles("preAlertFiles"), false);
  const ctAgentDebitCredit = ctFlag(initialJob?.is_agent_debit_credit_required, ctFiles("agentDebitCreditFiles"), false);
  // Agent Debit/Credit Note counts like LPO / Invoice
  const ctCsHod = ctLPO || ctInvoice || ctAgentDebitCredit || ctFiles("lpoFiles").length > 0 || ctFiles("invoiceFiles").length > 0;
  const ctNone = <span className={Styles.roEmpty}>No document uploaded.</span>;
  const ctList = (k, extra = {}) => ctFiles(k).length
    ? <FileChipList files={ctFiles(k)} onPreview={(i) => openPreview(ctFiles(k), i)} user={user} isAdmin={isAdmin} disabled {...extra} />
    : ctNone;
  const ctSlot = (label, required, list) => (
    <DocSlot label={label} rule={required ? "required" : "notRequired"} toggle={{ label: "Required?", node: <RequirementSwitch value={required} /> }}>
      {list}
    </DocSlot>
  );
  // Keep backend order as-is
  const history = initialJob?.approval_history || [];
  const ad = initialJob?.approval_details || {};

  /* Pre-fill logic */
  useEffect(() => {
    if (!initialJob) return;
    form.setFieldsValue(mapJobToFormValues(initialJob));
    const buckets = partitionDocuments(initialJob.documents || [], initialJob.name_of_executive);
    setDocs(buckets);
    setAttachments(buckets.attachments || []);
    setExecutiveDocuments(buckets.executiveDocuments || []);
    setSalesExecutiveFiles(buckets.salesExecutiveFiles || []);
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
  }, [initialJob, form, ad]);

  const withExecutiveDocs = (files) =>
    [...(files || []), ...executiveDocs].filter((doc, idx, arr) => {
      if (!doc) return false;
      if (doc.id == null) return true;
      return idx === arr.findIndex((d) => d?.id === doc.id);
    });

  const openPreview = (filesArray, idx = 0) => {
    if (!filesArray?.length) return;
    setPreviewLoading(true);
    setPreviewIndex(Math.max(0, Math.min(idx, filesArray.length - 1)));
    setPreviewVisible(true);
    setTimeout(() => {
      const filesWithMime = (filesArray || []).map((file) => {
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
      setPreviewUrls(filesWithMime);
      setPreviewLoading(false);
    }, 0);
  };

  const handleAction = async (action) => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    if (action === "Rejected") {
      // Show rejection modal instead of directly rejecting
      setRejectionModalVisible(true);
      setRejectionRemarks("");
      return;
    }

    // For Approval - proceed normally
    if (throttle.current) return;
    const approvalRemarks = form.getFieldValue("approvalRemarks");

    throttle.current = true;
    setLoading(true);
    try {
      if (!(await confirmAction("approve", setLoading))) return;
      const endpoint = `/liner/sales-input/${id}/approve/`;

      let payload;
      // For approval: send remarks + approved document IDs
      const unapprovedDocIds = (initialJob?.documents || [])
        .filter(d => d.is_cs_hod_approved === false)
        .map(d => d.id);

      payload = withActingRole({
        remarks: approvalRemarks,
        approved_document_ids: unapprovedDocIds
      }, ACTING_ROLES.CS_HOD);

      const res = await apiClient.post(endpoint, payload);
      if (res.data.status === "success") { message.success(res.data.message || "Approved successfully"); setTimeout(() => navigate("/"), 1500); }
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
      }, ACTING_ROLES.CS_HOD);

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
    if (throttle.current) return;
    throttle.current = true;
    setLoading(true);
    try {
      if (!(await confirmAction("save", setLoading))) return;
      const existingApprovalById = new Map(
        (initialJob?.documents || [])
          .filter((d) => d?.id != null)
          .map((d) => [d.id, d.is_cs_hod_approved])
      );

      const dm = (arr, docType, category) =>
        (arr || []).map(f => ({
          id: f.id,
          doc_type: docType,
          category,
          file_url: f.url || f.file_url,
          file_name: f.name || f.file_name,
          remarks: f.remarks || "",
          uploaded_by_user: f.uploaded_by_user,
          // Keep already-approved docs approved; only previously-false docs remain false.
          is_cs_hod_approved: existingApprovalById.get(f.id) === true,
        }));
      const payload = {
        general_remarks: remarks,
        documents: [
          ...dm(docs.releaseOrderFiles, "Release Order", "booking"),
          ...dm(docs.bocFiles, "BOC", "booking"),
          ...dm(docs.haulageCostFiles, "Haulage Cost", "booking"),
          ...dm(docs.haulierNoteFiles, "Haulage Note", "booking"),
          ...dm(docs.loadListFiles, "Load List", "booking"),
          ...dm(docs.lpoFiles, "LPO", "financial"),
          ...dm(docs.invoiceFiles, "Invoice", "financial"),
          ...dm(docs.hblFiles, "HBL", "financial"),
          ...dm(docs.hcsFiles, "HCS", "financial"),
          ...dm(docs.edFiles, "ED", "financial"),
          ...dm(docs.preAlertFiles, "PRE-ALERT", "financial"),
          ...dm(docs.bankSlips, "Bank Slip", "financial"),
          ...dm(docs.croFiles, "CRO", "financial"),
          ...withExecutiveDocs(attachments).map(f => ({
            ...f,
            doc_type: f.doc_type || "Attachment",
            category: f.category || "attachments",
            is_cs_hod_approved: existingApprovalById.get(f.id) === true,
          })),
        ],
      };
      const res = await apiClient.patch(`/liner/sales-input/${id}/`, payload);
      if (res.data.status === "success" || res.status === 200 || res.status === 201) {
        message.success(res.data.message || "Saved successfully");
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
      <UploadActivityContext.Provider
        value={{
          inc: () => setUploadingDocsCount((prev) => prev + 1),
          dec: () => setUploadingDocsCount((prev) => Math.max(0, prev - 1)),
        }}
      >
        <Spin spinning={loading}>
          <Form form={form} layout="vertical">

            {/* EXPORT DETAILS */}
            <Card className={Styles.card} bordered title={<CardHeader icon="basil:document-solid" title="EXPORT DETAILS (CS HOD APPROVAL)" open={open.export} onToggle={() => toggle("export")} />}>
              <div style={{ display: open.export ? "block" : "none" }}>
                <div style={{ marginBottom: 12 }}>
                  <Tag color="success" icon={<CheckCircleOutlined />}>Sales HOD Approved</Tag>
                  {initialJob?.status?.includes("REJECTED") && (
                    <div style={{ marginTop: 8, padding: 12, backgroundColor: "#fff2e8", border: "1px solid #ffbb96", borderRadius: 4 }}>
                      <div style={{ fontWeight: 600, color: "#d4380d", marginBottom: 4 }}>⚠️ Rejection Reason:</div>
                      <div style={{ color: "#595959" }}>{initialJob?.rejection_remarks || "Rejected by previous approver"}</div>
                    </div>
                  )}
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
                  {(fields) => fields.map(({ key, name, ...rest }) => (
                    <Row gutter={16} key={key} align="middle">
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "equipment_type"]} label="Equipment Type"><EquipmentTypeSelect disabled /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quantity"]} label="Qty"><Input placeholder="Qty" disabled variant="filled" /></Form.Item></Col>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "category"]} label="Category"><CategorySelect disabled /></Form.Item></Col>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quote"]} label="Quote"><TextArea placeholder="Quote" disabled variant="filled" autoSize={{ minRows: 1 }} /></Form.Item></Col>
                      <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "cost"]} label="Cost"><TextArea placeholder="Cost" disabled variant="filled" autoSize={{ minRows: 1 }} /></Form.Item></Col>
                    </Row>
                  ))}
                </Form.List>
                <Row gutter={16} style={{ marginTop: 8 }}>
                  <Col xs={24}>
                    <Form.Item className={Styles.formLabel} label="Other Charges">
                      <Input.TextArea value={otherChargesDisplay} placeholder="No other charges" disabled variant="filled" autoSize={{ minRows: 2 }} />
                    </Form.Item>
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
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Special Instruction if Any" name="special_instructions"><TextArea placeholder="Special Instructions" disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>
                  {/* Cross Trade: the Remarks the Sales Executive entered in Shipment Details (read-only, not a form field) */}
                  {/* Cross Trade Remarks hidden: the Remarks box is no longer on Sales Input, so CS HOD doesn't show it either */}
                  {/* {isCrossTrade && <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Remarks"><TextArea placeholder="Remarks" value={getShipmentRemarks(initialJob)} disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>} */}
                  {/* <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Remarks" name="remarks"><TextArea placeholder="Remarks" disabled variant="filled" rows={3} /></Form.Item></Col> */}
                  <Col xs={24} md={12}><Form.Item label="Executive Documents" className={Styles.formLabel}><FileChipList files={executiveDocs} disabled onPreview={(i) => openPreview(executiveDocs, i)} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Executive" name="name_of_executive"><Input placeholder="Sales Executive" disabled variant="filled" /></Form.Item></Col>
                  {/* Sales HOD picked at Sales Input, read-only (not a form field, so Save / Approve send the same values as before) */}
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Sales HOD"><Input placeholder="Sales HOD" value={initialJob?.sales_hod || ""} disabled variant="filled" /></Form.Item></Col>
                </Row>
                <Row gutter={16} style={{ marginTop: 8 }}>
                  {/* Liner: shown only when HBL was ticked at creation */}
                  {(!isLiner || normalizeBoolean(initialJob?.hbl)) && <Col xs={12} md={6}><Form.Item name="hbl" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>{hblLabel}</span></Checkbox></Form.Item></Col>}
                  <Col xs={12} md={6}><Form.Item name="fac" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>HCS</span></Checkbox></Form.Item></Col>
                  <Col xs={12} md={6}><Form.Item name="documentation" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Documentation</span></Checkbox></Form.Item></Col>
                  {!isCrossTrade && <Col xs={12} md={6}><Form.Item name="transportation" valuePropName="checked" noStyle><Checkbox disabled><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Transportation</span></Checkbox></Form.Item></Col>}
                </Row>
              </div>
            </Card>

            {/* PLACEMENT DETAILS — none for Cross Trade, nor without transportation */}
            {showPlacementDetails && <Card className={Styles.card} bordered title={<CardHeader icon="hugeicons:delivery-truck-02" title="PLACEMENT DETAILS" open={open.placement} onToggle={() => toggle("placement")} />}>
              <div style={{ display: open.placement ? "block" : "none" }}>
                <Form.List name="placementRows">
                  {(fields) => fields.map(({ key, name, ...restField }) => (
                    <Row key={key} gutter={16} align="middle">
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "equipment_type"]} label="Equip Type"><EquipmentTypeSelect disabled /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "no_of_containers"]} label="Vol"><InputNumber placeholder="Qty" precision={0} min={0} style={{ width: "100%" }} disabled variant="filled" /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "category"]} label="Category"><CategorySelect disabled /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "placement_time"]} label="Date/Time"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime format="DD-MM-YYYY HH:mm" disabled /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "pickup_location"]} label="Pickup/Delivery"><Input placeholder="Pickup/Delivery" disabled variant="filled" /></Form.Item></Col>
                      <Col xs={24} md={4}><Form.Item {...restField} name={[name, "special_remarks"]} label="Remarks"><TextArea placeholder="Remarks" disabled variant="filled" autoSize={{ minRows: 1 }} /></Form.Item></Col>
                    </Row>
                  ))}
                </Form.List>
              </div>
            </Card>}

            {/* BOOKING DETAILS (TECHNICAL DOCUMENTS) */}
            <Card className={Styles.card} bordered title={<CardHeader icon="fluent:box-24-filled" title="BOOKING DETAILS" open={open.booking} onToggle={() => toggle("booking")} />}>
              <div style={{ display: open.booking ? "block" : "none" }}>
                <Row gutter={[16, 8]}>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="AFSYS Job No." name="afsys_job_no"><Input placeholder="AFSYS Job No." disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Vessel" name="booking_vessel"><Input placeholder="Booking Vessel" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Voyage" name="booking_voyage"><Input placeholder="Booking Voyage" disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Vessel ETA Date" name="vessel_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Release ETA" name="vsl_initial_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label={isLiner ? "Actual ETA" : "Latest ETA"} name="vsl_latest_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="ETD" name="vsl_etd"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="POD ETA" name="pod_eta"><DatePicker placeholder="DD-MM-YYYY" style={{ width: "100%" }} disabled format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Reference No./ BL No." name="booking_ref_no"><Input placeholder="Booking Reference No./ BL No." disabled variant="filled" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Load List Cut-Off Date & Time" name="ll_cut_off_datetime"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime style={{ width: "100%" }} disabled format="DD-MM-YYYY HH:mm" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="SI Cut-Off Date & Time" name="si_cut_off_date"><DatePicker placeholder="DD-MM-YYYY HH:mm" showTime style={{ width: "100%" }} disabled format="DD-MM-YYYY HH:mm" /></Form.Item></Col>
                  <Col xs={24} md={24}><Form.Item className={Styles.formLabel} label="Booking Remarks" name="booking_remarks"><TextArea placeholder="Booking Remarks" disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>
                </Row>
                {!isCrossTrade && <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
                  <Col xs={24} md={12}><Form.Item label="Release Order(s)" className={Styles.formLabel}><FileChipList files={docs?.releaseOrderFiles || []} onPreview={(i) => openPreview(docs?.releaseOrderFiles || [], i)} user={user} isAdmin={isAdmin} disabled /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item label="BOC Attachment" className={Styles.formLabel}><FileChipList files={docs?.bocFiles || []} onPreview={(i) => openPreview(docs?.bocFiles || [], i)} user={user} isAdmin={isAdmin} disabled /></Form.Item></Col>
                </Row>}
              </div>
            </Card>

            {/* CNF DETAILS — no CNF stage in Cross Trade, nor without transportation */}
            {showCnfDetails && <Card className={Styles.card} bordered title={<CardHeader icon="mdi:file-document-multiple-outline" title="CNF DETAILS" open={open.cnfDetails} onToggle={() => toggle("cnfDetails")} />}>
              <div style={{ display: open.cnfDetails ? "block" : "none" }}>
                <Row gutter={[16, 16]}>
                  <Col xs={24} md={12}><Form.Item label="Haulage Cost Sheet" className={Styles.formLabel}><FileChipList files={docs?.haulageCostFiles || []} onPreview={(i) => openPreview(docs?.haulageCostFiles || [], i)} user={user} isAdmin={isAdmin} disabled /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item label="Haulier Note" className={Styles.formLabel}><FileChipList files={docs?.haulierNoteFiles || []} onPreview={(i) => openPreview(docs?.haulierNoteFiles || [], i)} user={user} isAdmin={isAdmin} disabled /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item label={loadListLabel} className={Styles.formLabel}><FileChipList files={docs?.loadListFiles || []} onPreview={(i) => openPreview(docs?.loadListFiles || [], i)} user={user} isAdmin={isAdmin} disabled /></Form.Item></Col>
                  <Col xs={24} md={12}>
                    <Form.Item label="ED" className={Styles.formLabel}>
                      {(docs?.edFiles || []).length === 0 ? (
                        <div style={{ fontSize: 12, color: '#bfbfbf', padding: '4px 11px', backgroundColor: '#f5f5f5', border: '1px solid #d9d9d9', borderRadius: '4px', minHeight: 32, display: 'flex', alignItems: 'center' }}>No documents</div>
                      ) : (
                        <FileChipList files={docs?.edFiles || []} onPreview={(i) => openPreview(docs?.edFiles || [], i)} user={user} isAdmin={isAdmin} disabled />
                      )}
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={24}><Form.Item label="CNF Remarks" name="cnf_remarks" className={Styles.formLabel}><TextArea placeholder="CNF Remarks" disabled variant="filled" autoSize={{ minRows: 2 }} /></Form.Item></Col>
                </Row>
              </div>
            </Card>}

            {/* CROSS TRADE DOCUMENTS — as set up by the CS team (read-only) */}
            {isCrossTrade && (
              <CrossTradeDocuments open={open.crossTradeDocs} onToggle={() => toggle("crossTradeDocs")}>
                <Gate title="Release Order & BOC">
                  {ctSlot("Release Order(s)", ctRO, ctList("releaseOrderFiles"))}
                  {ctSlot("BOC Attachment", ctBOC, ctList("bocFiles"))}
                </Gate>
                <Gate title="LPO, Invoice & CS HOD" description="CS HOD is optional. Select one if LPO or Invoice needs approval; leave it blank to skip CS HOD approval.">
                  {ctSlot("LPO", ctLPO, ctList("lpoFiles", { additionalFiles: getAdditionalDocs(ctFiles("lpoFiles")), showStatus: true }))}
                  {ctSlot("Invoice", ctInvoice, ctList("invoiceFiles", { additionalFiles: getAdditionalDocs(ctFiles("invoiceFiles")), showStatus: true }))}
                  {ctSlot("CS HOD Approval", ctCsHod, ctCsHod
                    ? <Form.Item name="cs_hod" noStyle><Select disabled options={csHodOptions} labelRender={renderUserLabel(csHodOptions)} placeholder="—" variant="filled" style={{ width: "100%" }} /></Form.Item>
                    : <span className={Styles.roEmpty}>CS HOD approval not required.</span>)}
                  {ctSlot("Pre-Alert", ctPreAlert, ctList("preAlertFiles"))}
                  {ctSlot("Agent Debit/Credit Note", ctAgentDebitCredit, ctList("agentDebitCreditFiles"))}
                  {/* HBL / HCS are only uploaded when the Sales Executive ticked them */}
                  <DocSlot label={hblLabel} rule={normalizeBoolean(initialJob?.hbl) ? undefined : "notRequired"} hint={normalizeBoolean(initialJob?.hbl) ? null : "Not selected by Sales Executive."}>{ctList("hblFiles")}</DocSlot>
                  <DocSlot label="HCS" rule={normalizeBoolean(initialJob?.fac) ? undefined : "notRequired"} hint={normalizeBoolean(initialJob?.fac) ? null : "Not selected by Sales Executive."}>{ctList("hcsFiles")}</DocSlot>
                </Gate>
              </CrossTradeDocuments>
            )}

            {/* ALL UPLOADED DOCUMENTS (CS DOCUMENTS STAGE) — Cross Trade uses the section above */}
            {!isCrossTrade && <Card className={Styles.card} bordered title={<CardHeader icon="mdi:file-document-outline" title="FINANCIAL DOCUMENTS OVERVIEW" open={open.documents} onToggle={() => toggle("documents")} />}>
              <div style={{ display: open.documents ? "block" : "none" }}>
                {/* CS HOD on its own row; LPO and Invoice side by side (stacked on small screens) */}
                <Row gutter={[24, 16]}>
                  <Col xs={24} md={12} lg={8}>
                    <Typography.Text strong style={{ display: 'block', fontSize: 13, color: '#4b5563' }}>CS HOD</Typography.Text>
                    <Form.Item name="cs_hod" noStyle>
                      <Select disabled options={csHodOptions} labelRender={renderUserLabel(csHodOptions)} placeholder="—" variant="filled" style={{ width: '100%', marginTop: 8 }} />
                    </Form.Item>
                  </Col>
                </Row>
                <Row gutter={[24, 16]} style={{ marginTop: 16 }}>
                  {[
                    { label: 'LPO', files: docs?.lpoFiles || [] },
                    { label: 'INVOICE', files: docs?.invoiceFiles || [] },
                  ].map(({ label, files }) => (
                    <Col key={label} xs={24} md={12}>
                      <Typography.Text strong style={{ display: 'block', fontSize: 13, color: '#4b5563' }}>{label}</Typography.Text>
                      {files?.length > 0
                        ? <FileChipList files={files} onPreview={(i) => openPreview(files, i)} user={user} isAdmin={isAdmin} disabled additionalFiles={getAdditionalDocs(files)} showStatus />
                        : <div style={{ marginTop: 8 }}>
                          <Upload disabled showUploadList={false}>
                            <Button size="small" icon={<UploadOutlined />} disabled style={{ fontSize: 12, color: '#bfbfbf', borderColor: '#d9d9d9' }}>
                              No documents
                            </Button>
                          </Upload>
                        </div>
                      }
                    </Col>
                  ))}
                </Row>
              </div>
            </Card>}

            {/* ATTACHMENTS AND COMMENTS */}
            <Card className={Styles.card} bordered title={<CardHeader icon="mdi:comment-text-multiple-outline" title="ATTACHMENTS AND COMMENTS" open={open.attachments} onToggle={() => toggle("attachments")} />}>
              <div style={{ display: open.attachments ? "block" : "none" }}>
                <Row gutter={32}>
                  <Col xs={24} md={12}>
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>REMARKS</Typography.Text>
                    <div style={{ maxHeight: 300, overflowY: 'auto', marginBottom: 16 }}>
                      {remarks.map((r, i) => {
                        const isObject = typeof r === 'object' && r !== null;
                        const authorName = isObject ? r.user_name : null;
                        const canDelete = canDeleteRemark(r);
                        return (
                          <div key={i} style={{ position: 'relative', padding: '12px 32px 12px 12px', backgroundColor: '#f9f9f9', border: '1px solid #e5e7eb', borderRadius: 8, marginBottom: 8 }}>
                            {canDelete && <Button type="text" size="small" danger icon={<DeleteOutlined />} style={{ position: "absolute", top: 6, right: 6 }} onClick={() => setRemarks((p) => p.filter((_, j) => j !== i))} />}
                            <p style={{ margin: 0, fontSize: 13, color: '#1f2937', whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{isObject ? r.text : r}</p>
                            {authorName && <Typography.Text style={{ fontSize: '13px', fontWeight: 500, color: '#374151', display: 'block', marginTop: 6, wordBreak: 'break-word' }}>— {authorName} {r.date ? `on ${dayjs(r.date).tz("Asia/Dubai").format("DD MMM YY HH:mm")}` : ""}</Typography.Text>}
                          </div>
                        );
                      })}
                      {remarks.length === 0 && <Typography.Text type="secondary" style={{ fontStyle: 'italic', fontSize: 12 }}>No general remarks yet.</Typography.Text>}
                    </div>
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>ADD REMARK</Typography.Text>
                    <TextArea value={newRemark} onChange={(e) => setNewRemark(e.target.value)} placeholder="Enter your remarks here…" autoSize={{ minRows: 3 }} style={{ marginBottom: 12 }} />
                    <Button type="primary" onClick={() => { if (newRemark.trim()) { setRemarks(p => [...p, createRemark(newRemark, user)]); setNewRemark(""); } }} icon={<PlusOutlined />}>Add Remark</Button>
                  </Col>
                  <Col xs={24} md={12}>
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>GENERAL ATTACHMENTS</Typography.Text>
                    <DocUploadField label="Attachment" files={attachments} setFiles={setAttachments} salesInputId={id} category="attachments" docType="Attachment" onPreview={openPreview} user={user} isAdmin={isAdmin} lockSaved={usesDraftUploads(initialJob)} />
                  </Col>
                </Row>
              </div>
            </Card>

            {/* APPROVAL STATUS & HISTORY */}
            <Card className={Styles.card} bordered title={<CardHeader icon="mdi:check-decagram-outline" title="APPROVAL STATUS & HISTORY" open={open.approvalStatus} onToggle={() => toggle("approvalStatus")} />}>
              <div style={{ display: open.approvalStatus ? "block" : "none" }}>
                <Table dataSource={history} columns={[
                  { title: "Stage", dataIndex: "stage" },
                  { title: "Pending With", dataIndex: "pending_with" },
                  { title: "Updated By", dataIndex: "updated_by_user_name", render: (n, r) => (<Space direction="vertical" size={0}><ScrollSafeTooltip title={r.updated_by_user_email || null}><span style={{ fontSize: 13, fontWeight: 500, color: "#1f2937", whiteSpace: "nowrap" }}>{n || r.updated_by_name || "N/A"}</span></ScrollSafeTooltip><span style={{ fontSize: 11, color: "#6b7280", whiteSpace: "nowrap" }}>{r.updated_by_department || r.updated_by_role || ""}</span></Space>) },
                  { title: "Status", dataIndex: "status", render: (s) => (<Tag color={STATUS_COLOR[s] || STATUS_COLOR[s?.toLowerCase()] || "default"}>{s?.toUpperCase()}</Tag>) },
                  { title: "Remarks", dataIndex: "remarks", width: 320, render: (value) => <RemarksCell value={value} /> },
                  { title: "Updated Date", dataIndex: "created_at", render: (d) => d ? dayjs(d).tz("Asia/Dubai").format("DD-MM-YYYY HH:mm") : "N/A" }
                ]} rowKey="id" pagination={false} size="small" scroll={{ x: 'max-content' }} />

                <div style={{ marginTop: 16, padding: 16, backgroundColor: "#fff", borderRadius: 12, border: "1px solid #e0e7ff", boxShadow: "0 2px 8px rgba(0,0,0,0.05)" }}>
                  <Typography.Text strong style={{ display: "block", marginBottom: 12, color: "#1f2937" }}>Approval Remarks</Typography.Text>
                  <Form.Item name="approvalRemarks"><TextArea placeholder="Enter final approval remarks..." rows={3} style={{ borderRadius: 8 }} /></Form.Item>
                </div>
              </div>
            </Card>

            {/* ACTION BUTTONS (BOTTOM CENTER) */}
            <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'center', gap: 16, width: '100%', paddingBottom: '40px', flexWrap: 'wrap' }}>
              {(hasPendingDocuments || isDisabled) && (
                <>
                  <Button
                    size="large"
                    onClick={handleSave}
                    icon={<Icon icon="mdi:content-save-outline" />}
                    loading={loading}
                    disabled={isDocumentUploading || loading}
                    style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
                  >
                    Save
                  </Button>
                  <Button
                    type="primary"
                    size="large"
                    onClick={() => handleAction("Approved")}
                    icon={<Icon icon="mdi:check-circle" />}
                    loading={loading}
                    disabled={isDocumentUploading || loading}
                    style={{ borderRadius: 8, height: 48, padding: "0 40px", backgroundColor: "#10b981", borderColor: "#10b981", fontSize: 16, fontWeight: '600' }}
                  >
                    Approve (CS HOD)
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
                </>
              )}
              <Button
                size="large"
                onClick={() => confirmLeave(navigate)}
                icon={<Icon icon="mdi:close" />}
                style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}
              >
                Cancel
              </Button>
            </div>
          </Form>
        </Spin>
      </UploadActivityContext.Provider>
      <Modal open={previewVisible} footer={null} title="Document Preview" onCancel={() => setPreviewVisible(false)} width="90%" style={{ top: 20 }} styles={{ body: { height: "87vh", padding: 0 } }} destroyOnHide>
        {previewLoading && (
          <div style={{ height: "87vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Spin size="large" />
          </div>
        )}
        {previewVisible && !previewLoading && previewUrls.length > 0 && (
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
const CsHodApproval = () => (
  <ProtectedApprovalRoute routeKey="cs-hod-approval">
    {({ jobData, user }) => <CsHodApprovalPage jobData={jobData} user={user} />}
  </ProtectedApprovalRoute>
);

export default CsHodApproval;
