import { useEffect, useState, useCallback, useRef, createContext, useContext } from "react";
import { useNavigate, useParams } from "react-router";
import {
  Form,
  Input,
  InputNumber,
  Select,
  DatePicker,
  TimePicker,
  Button,
  Radio,
  Table,
  Upload,
  Tag,
  Space,
  Row,
  Col,
  Typography,
  Card,
  Modal,
  Spin,
  Alert,
  Checkbox,
  Switch,
  message,
} from "antd";
import {
  PlusOutlined,
  DeleteOutlined,
  UploadOutlined,
  PaperClipOutlined,
  EyeOutlined,
  CheckCircleOutlined,
  EditOutlined,
  CheckOutlined,
} from "@ant-design/icons";
import { Icon } from "@iconify/react";
import dayjs from "../../../dayjs-config";
import ProtectedApprovalRoute from "../ProtectedApprovalRoute";
import { activeUserOptions, renderUserOption, renderUserLabel, userOptionLabel } from "../../StatusDot";
import { computeUserRoles } from "../utils/roleUtils";
import { computeJobContext, isCrossTradeJob, getShipmentRemarks, isJobRejected } from "../utils/jobContextUtils";
import { computeSectionLocks, canCSEditPlacement } from "../utils/sectionLocks";
import { computeCanApprove } from "../utils/canApprove";
import { mapJobToFormValues, partitionDocuments } from "../utils/formMapper";
import { normalizeBoolean, yesWhereFilesExist } from "../utils/formUtils";
import { buildCommonPayload } from "../utils/payloadBuilders";
import { validateApprovalAction } from "../utils/approvalValidations";
import { confirmAction, confirmLeave } from "../utils/confirmAction";
import { isWithinUploadLimit } from "../utils/fileSizeLimit";
import { savedDocIdSet, usesDraftUploads, isRejectedBackToCs, lockedDocIdSet } from "../utils/draftDocs";
import { getAdditionalDocs } from "../utils/additionalDocs";
import { createRemark, canDeleteRemark } from "../utils/remarksUtils";
import DocStatusTags from "../components/Common/DocStatusTags";
import UploadButtonWithLimit from "../components/Common/UploadButtonWithLimit";
import RejectionReasonBox from "../components/Common/RejectionReasonBox";
import CrossTradeDocuments, { Gate, DocSlot, RequirementSwitch } from "../components/CrossTrade/CrossTradeDocuments";
import EquipmentTypeSelect from "../../SalesInput/EquipmentType";
import CategorySelect from "../../SalesInput/Category";
import MultiFileViewer from "../../Viewer/MultiFileViewer";
import ScrollSafeTooltip, { RemarksCell } from "../../ScrollSafeTooltip";
import apiClient from "../../../api/apiclient";
import { uploadErrorMessage, uploadSucceededUiFailedMessage } from "../../../api/uploadError";
import { deleteDocument } from "../../../utils/documentApi";
import Styles from "../Approval.module.css";

const { TextArea } = Input;
const { Option } = Select;

const STATUS_COLOR = { Submitted: "processing", Draft: "default" };
const UploadActivityContext = createContext(null);
// Ids of files that may no longer be deleted (Cross Trade, after CS Verify & Confirm)
const LockedDocsContext = createContext(null);
// Rejected back to CS (CS HOD / Accounts): any CS member may delete CS's own documents until CS submits
const RejectedToCsContext = createContext(false);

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

/* ── FileChipList ── */
const FileChipList = ({ files, color = "blue", onRemove, onPreview, onRemarkChange, disabled, user, isAdmin, additionalFiles = [], showStatus = false, lockedDocIds, allowAnyDelete = false }) => (
  <div style={{ marginTop: 8 }}>
    {files.map((file, i) => {
      const isOwner = file.uploaded_by_user === user?.id || !file.id;
      const canEditFile = !disabled && (isAdmin || isOwner);
      // Liner RO / BOC: any CS user may delete until CS verifies & confirms
      const canDeleteFile = canEditFile || (!disabled && allowAnyDelete);
      return (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px', padding: '8px', border: '1px solid #f0f0f0', borderRadius: '4px', backgroundColor: '#fafafa' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: "flex", alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              <Icon icon="famicons:document-attach" style={{ color: '#747474', flexShrink: 0 }} />
              <Typography.Text style={{ whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{file.name || file.file_name}</Typography.Text>
              {file.uploaded_by_user_name && (
                <Typography.Text style={{ fontSize: '12px', fontWeight: 500, color: '#4b5563', marginLeft: 4, minWidth: 0, whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>({file.uploaded_by_user_name})</Typography.Text>
              )}
              <DocStatusTags file={file} isAdditional={additionalFiles.includes(file)} showStatus={showStatus} />
            </div>
            <Space>
              <ScrollSafeTooltip title="Preview"><Button icon={<EyeOutlined />} type="link" size="small" onClick={() => onPreview(i)} /></ScrollSafeTooltip>
              {canDeleteFile && !lockedDocIds?.has(file.id) && <ScrollSafeTooltip title="Delete"><Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => onRemove(i)} /></ScrollSafeTooltip>}
            </Space>
          </div>
          {canEditFile ? (
            <TextArea   className={Styles.remarkInput} size="large" placeholder="Remarks..." value={file.remarks || ""} onChange={(e) => onRemarkChange(i, e.target.value)} autoSize={{ minRows: 1 }} style={{ fontSize: '12px', marginTop: '2px', padding: "7px", whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }} />
          ) : (
            file.remarks && <Typography.Text   className={Styles.remarkInput} type="secondary" italic style={{ fontSize: '10px', paddingLeft: '4px', whiteSpace: 'normal', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{file.remarks}</Typography.Text>
          )}
        </div>
      );
    })}
  </div>
);

/* ── DocUploadField ── */
const DocUploadField = ({ label, files, setFiles, color = "purple", onPreview, salesInputId, category = "general", docType = "Other", disabled = false, restrictionMessage = null, isMasterMode = false, user, isAdmin, additionalFiles = [], showStatus = false, allowAnyDelete = false }) => {
  const debounceTimerField = useRef(null);
  const pendingCountRef = useRef(0);
  const [uploading, setUploading] = useState(false);
  const uploadActivity = useContext(UploadActivityContext);
  const lockedDocIds = useContext(LockedDocsContext);
  const rejectedToCs = useContext(RejectedToCsContext);
  const anyDelete = allowAnyDelete || rejectedToCs;
  const handleBeforeUpload = async (file) => {
    if (disabled) return false;
    if (restrictionMessage) { message.error(restrictionMessage); return false; }
    if (isMasterMode) { message.warning("Uploads are disabled in View-Only Mode"); return false; }
    if (!salesInputId && !isMasterMode) { message.warning("Save the draft first before uploading documents"); return false; }
    if (!isWithinUploadLimit(file)) return false;
    if (files.length + pendingCountRef.current >= 20) { message.warning("Maximum 20 files allowed per section."); return false; }
    pendingCountRef.current += 1;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('doc_type', docType);
    formData.append('category', category);
    uploadActivity?.inc?.();
    setUploading(true);
    try {
   
      let response;
      try {
        response = await apiClient.post(`/liner/sales-input/${salesInputId}/upload-document/`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      } catch (err) {
        message.error(uploadErrorMessage(err));
        return false;
      }

      try {
        if (response.data.status === "success") {
          const uploadedDoc = response.data.data;
          setFiles((prev) => [...(prev || []), { id: uploadedDoc.id, name: uploadedDoc.file_name, url: uploadedDoc.file_url, file_name: uploadedDoc.file_name, file_url: uploadedDoc.file_url, doc_type: docType, remarks: "", created_at: uploadedDoc.created_at, is_cs_hod_approved: uploadedDoc.is_cs_hod_approved, uploaded_by_user: user?.id, uploaded_by_user_name: uploadedDoc.uploaded_by_user_name || user?.get_full_name || user?.name || "Me" }]);
          uploadActivity?.onUploaded?.();
          message.success(response.data.message || `${label} uploaded successfully`);
        } else { message.error(`Upload failed: ${response.data.message || `${label} was rejected by the server.`}`); }
      } catch (uiErr) {
       
        console.error("Upload succeeded but the page could not be updated:", uiErr);
        message.warning(uploadSucceededUiFailedMessage(label));
      }
    }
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
          <Upload multiple showUploadList={false} beforeUpload={handleBeforeUpload} disabled={disabled || uploading}>
            <Button size="small" icon={<UploadOutlined />} style={{ fontSize: 12 }} disabled={disabled || uploading}>{files.length === 0 ? `Upload ${label}` : "Add More"}</Button>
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
              if (f.id && lockedDocIds?.has(f.id)) return;
              if (f.id) {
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
            lockedDocIds={lockedDocIds}
            onPreview={(i) => onPreview(files, i)}
            onRemarkChange={handleRemarkChange}
            disabled={disabled}
            user={user}
            isAdmin={isAdmin}
            additionalFiles={additionalFiles}
            showStatus={showStatus}
            allowAnyDelete={anyDelete}
          />
        )}
      </div>
    </Spin>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN PAGE COMPONENT
═══════════════════════════════════════════════════════════════════════════ */
const CsUpdatePage = ({ jobData: initialJobData, user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const actionThrottleRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [jobData, setJobData] = useState(initialJobData);
  const [open, setOpen] = useState({
    export: true, container: true, others: true, otherDetails: true,
    placement: true, booking: true, bankAccounts: false,
    documents: true, attachments: true, approvalStatus: true,
    workflowSelectors: true, crossTradeDocs: true,
  });
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewUrls, setPreviewUrls] = useState([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [bankSlips, setBankSlips] = useState([]);
  const [releaseOrderFiles, setReleaseOrderFiles] = useState([]);
  const [bocFiles, setBocFiles] = useState([]);
  const [agentDebitCreditFiles, setAgentDebitCreditFiles] = useState([]);
  const [haulageCostFiles, setHaulageCostFiles] = useState([]);
  const [loadListFiles, setLoadListFiles] = useState([]);
  const [lpoFiles, setLpoFiles] = useState([]);
  const [invoiceFiles, setInvoiceFiles] = useState([]);
  const [hcsFiles, setHcsFiles] = useState([]);
  const [croFiles, setCroFiles] = useState([]);
  const [edFiles, setEdFiles] = useState([]);
  const [haulierNoteFiles, setHaulierNoteFiles] = useState([]);
  const [preAlertFiles, setPreAlertFiles] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [executiveDocuments, setExecutiveDocuments] = useState([]);
  const [salesExecutiveFiles, setSalesExecutiveFiles] = useState([]);
  const [hblFiles, setHblFiles] = useState([]);
  const [csHodUsers, setCsHodUsers] = useState([]);
  // CS HOD: active users only; a saved CS HOD since deactivated stays, disabled (activeUserOptions)
  const csHodWatched = Form.useWatch("cs_hod", form);
  const csHodOptions = activeUserOptions(csHodUsers, (item) => ({
    value: String(item.id), label: userOptionLabel(item), isOnLeave: !!item.is_leave,
  }), csHodWatched);
  const [otherCharges, setOtherCharges] = useState([]);
  const [chargeInput, setChargeInput] = useState("");
  const [remarks, setRemarks] = useState([]);
  const [newRemark, setNewRemark] = useState("");
  const [approvalHistory, setApprovalHistory] = useState([]);
  
  const [rejectionModalVisible, setRejectionModalVisible] = useState(false);
  const [rejectionRemarks, setRejectionRemarks] = useState("");
  const [rejectionLoading, setRejectionLoading] = useState(false);
  const [uploadingDocsCount, setUploadingDocsCount] = useState(0);

  const [hasUploadedDoc, setHasUploadedDoc] = useState(false);
  const isDocumentUploading = uploadingDocsCount > 0;

  /* ── Compute roles, context, locks ── */
  const {
    isAdmin: _userIsAdmin, isCS, userFullName, hasAllowedRole
  } = computeUserRoles(user);

  const isAdminForCsUpdate = false;
  const isAdmin = false;

  const roles = { isCS: true, isAdmin: isAdminForCsUpdate, userFullName };

  const {
    currentStage, isCreator,
    isLiner, isCrossTrade, isForwarding, isOthers,
    isMasterMode, isExtended, isTerminal,
    isStage2, stage2, isStage2ButtonsHidden, isCSDoneWaitingHOD,
  } = computeJobContext({ jobData, id, user, approvalHistory, roles });


  const hblLabel = isCrossTrade ? "BL" : "HBL"; // Cross Trade calls the HBL "BL" (display only; doc_type stays "HBL")
  const loadListLabel = isLiner ? "Customer Load List" : "Load List"; // Liner calls the CNF Load List "Customer Load List" (display only)
  const csViewOnly = isLiner && !isMasterMode && (currentStage !== "2" || (!isCrossTrade && !!jobData?.is_cs_updated && !/REJECTED/i.test(jobData?.status || "")));

  const {
    baseLocked,
    isSalesSectionLocked, isBookingSectionLocked,
    isAccountsEditableFieldLocked,
    isCSUploadLocked, isEDUploadLocked, isCNFUploadLocked,
    isRequirementSelectorLocked: requirementSelectorLockedBase,
    showDocumentUploads, showROBOCForCS, needsLpoInvoice, hideCnfFromCS,
  } = computeSectionLocks({
    isAdmin: isAdminForCsUpdate, isCS: true, isCNF: false, isSalesExecutive: false, isCreator: false,
    isCSHOD: false, isAccountsTeam: false, isHOD: false, isSalesHOD: false,
    currentStage: "2", isMasterMode, isTerminal: isTerminal || csViewOnly, isForwarding,
    isLiner, isExtended, isOthers,
    isStage2: true, isCNFStage: false, isCSHODStage: false, isAccountsStage: false,
    stage2: { ...stage2, creatorLocked: false }, isCSDoneWaitingHOD, jobData,
  });

  // Yes/No requirement switches (and CS HOD) are frozen along with everything else once CS has confirmed
  const isRequirementSelectorLocked = requirementSelectorLockedBase || csViewOnly;

  /* ── Form watches ── */
  const isLLReqForm = Form.useWatch("is_load_list_required", form);
  const isHNReqForm = Form.useWatch("is_haulier_note_required", form);
  const isROReqForm = Form.useWatch("is_release_order_required", form);
  const isBOCReqForm = Form.useWatch("is_boc_required", form);
  const isAgentDebitCreditReqForm = Form.useWatch("is_agent_debit_credit_required", form);
  const isLNR_LPO_ReqForm = Form.useWatch("is_lpo_invoice_required", form);
  const isPaymentReqForm = Form.useWatch("is_payment_processing_required", form);
  const facFlagForm = Form.useWatch("fac", form);
  const hblFlagForm = Form.useWatch("hbl", form);
  const documentationFlagForm = Form.useWatch("documentation", form);
  const transportationFlagForm = Form.useWatch("transportation", form);

  const isLLReq = normalizeBoolean(isLLReqForm, jobData?.is_load_list_required);
  const isHNReq = normalizeBoolean(isHNReqForm, jobData?.is_haulier_note_required);
  const isROReq = normalizeBoolean(isROReqForm, jobData?.is_release_order_required);
  const releaseOrderRequirementMet = isROReq || (!isLiner && !isExtended) || isMasterMode;
  

  const isBOCReq = normalizeBoolean(isBOCReqForm, (isCrossTrade || isLiner) ? (jobData?.is_boc_required ?? true) : jobData?.is_boc_required);
  const bocRequirementMet = isBOCReq || (!isLiner && !isExtended) || isMasterMode;
  const crossTradeRODisabled = isCrossTrade && !isROReq;
  const crossTradeBOCDisabled = isCrossTrade && !isBOCReq;
  // Liner uses the same Yes/No slots: No closes the upload for CS too
  const linerRODisabled = isLiner && !isROReq;
  const linerBOCDisabled = isLiner && !isBOCReq;


  const isLpoReqCT = normalizeBoolean(Form.useWatch("is_lpo_required", form), jobData?.is_lpo_required ?? true);
  const isInvoiceReqCT = normalizeBoolean(Form.useWatch("is_invoice_required", form), jobData?.is_invoice_required ?? true);
 
  const isPreAlertReqCT = normalizeBoolean(Form.useWatch("is_pre_alert_required", form), jobData?.is_pre_alert_required ?? true);
  const isAgentDebitCreditReqCT = normalizeBoolean(isAgentDebitCreditReqForm, jobData?.is_agent_debit_credit_required ?? false);

  // Agent Debit/Credit Note counts like LPO / Invoice (CS HOD optional, then Accounts)
  const csHodForcedCT = isLpoReqCT || isInvoiceReqCT || isAgentDebitCreditReqCT
    || lpoFiles.length > 0 || invoiceFiles.length > 0 || agentDebitCreditFiles.length > 0;
  const csHodRequiredCT = csHodForcedCT;
  const csHodSelectedCT = !!Form.useWatch("cs_hod", form);
  // A Yes can't be switched back to No while that document still has files — delete them first.
  const YES_LOCKED_HINT = "Delete the file first to choose No.";
  const NOT_SELECTED_BY_SALES = "Not selected by Sales Executive.";

  // Forwarding: CS sees only the services Sales ticked (HBL, HCS, Documentation, Transportation).
  // Hidden with display:none so the saved value stays on the form; admins still see all four.
  const SERVICE_FLAGS = ["hbl", "fac", "documentation", "transportation"];
  const hideUnselectedService = (flag) => isForwarding && !_userIsAdmin && !normalizeBoolean(jobData?.[flag]);
  const noServiceSelected = SERVICE_FLAGS.every(hideUnselectedService);
  const hiddenServiceStyle = (flag) => (hideUnselectedService(flag) ? { display: "none" } : undefined);

  // Release Order: on Liner and Forwarding, CS may upload at any stage/status (on Liner only the Yes/No gates it).
  // Cross Trade keeps the normal stage lock.
  const releaseOrderDisabled = ((isCS && (isLiner || isForwarding)) ? isMasterMode : baseLocked) || (isCNFUploadLocked && !isCS) || (!releaseOrderRequirementMet && !isCS) || crossTradeRODisabled || linerRODisabled;
  const releaseOrderRestrictionMessage = (() => {
    if (isCNFUploadLocked && !isCS) return isLiner ? "CNF is allowed to upload it" : null;
    if (!releaseOrderRequirementMet && !isCS) return "Release Order upload is disabled until the requirement is turned on.";
    if (crossTradeRODisabled || linerRODisabled) return "Release Order upload is disabled until the requirement is turned on.";
    return null;
  })();
  const bocDisabled = baseLocked || (isCNFUploadLocked && !isCS) || (!bocRequirementMet && !isCS) || crossTradeBOCDisabled || linerBOCDisabled;

  const crossTradeBocUploadDisabled = isMasterMode || isTerminal || crossTradeBOCDisabled || (csViewOnly && currentStage !== "2");
  const bocRestrictionMessage = (() => {
    if (isCNFUploadLocked && !isCS && isLiner) return "CNF is allowed to upload it";
    if (!bocRequirementMet && !isCS) return "BOC upload is disabled until the requirement is turned on.";
    if (crossTradeBOCDisabled || linerBOCDisabled) return "BOC upload is disabled until the requirement is turned on.";
    return null;
  })();
  const haulierNoteEnabled = isHNReq || (!isLiner && !isExtended) || isMasterMode;
  const isPaymentReq = normalizeBoolean(isLNR_LPO_ReqForm, jobData?.is_lpo_invoice_required) || normalizeBoolean(isPaymentReqForm, jobData?.is_payment_processing_required);
  const facFlag = normalizeBoolean(facFlagForm, jobData?.fac);
  const hblFlag = normalizeBoolean(hblFlagForm, jobData?.hbl);
  const documentationFlag = normalizeBoolean(documentationFlagForm, jobData?.documentation);
  const transportationFlag = normalizeBoolean(transportationFlagForm, jobData?.transportation);

  const toggle = (key) => setOpen((p) => ({ ...p, [key]: !p[key] }));
  // Liner: CS may add extra container rows and edit saved ones. Rows CS adds are editable straight away;
  // saved rows (they carry an id) are read-only until CS clicks Edit on that row. Changes persist on Save/Approve.
  // CS keeps the rows until it submits the LPO / Invoice (stage 4, CsDocuments) - also after its
  // Verify & Confirm (stage 2, waiting for Sales HOD) and while the job is with CNF (stage 3), when
  // this page is otherwise view-only. From stage 5 on they are read-only (see CsDocuments).
  const linerContainersOpenAfterVerify = isLiner && csViewOnly && ["2", "3"].includes(currentStage) && !isTerminal;
  const canAddContainerRows = isLiner && ((isSalesSectionLocked && !baseLocked) || linerContainersOpenAfterVerify);
  // Liner: Other Charges opens to CS together with the container rows (Sales' own chip editor is unchanged)
  const canCSEditOtherCharges = isSalesSectionLocked && canAddContainerRows;
  const [editingContainerIds, setEditingContainerIds] = useState(() => new Set());
  const containerRowId = (name) => form.getFieldValue(["containerRows", name, "id"]);
  const isContainerRowLocked = (name) => {
    if (!isSalesSectionLocked) return false;
    if (!canAddContainerRows) return true;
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
  const showPlacement = transportationFlag || isMasterMode;
  // Placement Details stays open to CS until Sales HOD approves — see sectionLocks.js
  const canEditPlacement = csViewOnly
    ? !isTerminal && ["2", "3"].includes(currentStage)
    : canCSEditPlacement({
        isAdmin: isAdminForCsUpdate, isCS: true,
        currentStage, isMasterMode, isTerminal, jobData,
      });
  // CS may change only Date/Time, Pickup/Delivery and Remarks; they ride along
  // on the page's existing Save / Submit calls. Equipment, volume, category keep
  // the sales-section lock.
  const placementLocked = canEditPlacement ? false : isSalesSectionLocked;
  const isHalted = isCrossTrade && (jobData?.status === "STOPPED" || jobData?.is_blocked);

  // Liner / Forwarding / Cross Trade: every saved file is locked - mandatory or not. Only this user's
  // drafts (uploaded, not yet Saved / Verify & Confirm - backend is_saved false) keep their Delete icon.
  // Rejected back to CS (CS HOD / Accounts): CS's own documents are deletable until CS submits again.
  const rejectedToCs = isRejectedBackToCs(jobData);
  const lockedDocIds = usesDraftUploads(jobData)
    ? (rejectedToCs ? lockedDocIdSet(jobData, user) : savedDocIdSet(jobData?.documents))
    : new Set();

  const canApprove = computeCanApprove({
    hasAllowedRole, isAdmin: isAdminForCsUpdate, currentStage: "2",
    isLiner, isCrossTrade, isForwarding, isExtended,
    isCS: true, isCNF: false, isCNFHOD: false, isCSHOD: false, isAccountsTeam: false, isSalesHOD: false,
    isCNFDone: false, isCNFStage: false, isCSHODStage: false, isThisJobsCSHOD: false, stage2,
  });

  const openPreview = (filesArray, localIdx) => {
    const urls = filesArray.map((f) => f.url || f.file_url).filter(Boolean);
    if (!urls.length) return;
    setPreviewUrls(urls);
    setPreviewIndex(Math.max(0, Math.min(localIdx, urls.length - 1)));
    setPreviewVisible(true);
  };

  /* ── Effects ── */
  useEffect(() => {
    if (!jobData) return;
    form.setFieldsValue(mapJobToFormValues(jobData));
    // Cross Trade: LPO / Invoice default to Yes, same as the CS Documents stage
    if (isCrossTradeJob(jobData)) {
      form.setFieldsValue({
        is_lpo_required: normalizeBoolean(jobData.is_lpo_required, true),
        is_invoice_required: normalizeBoolean(jobData.is_invoice_required, true),
        is_pre_alert_required: normalizeBoolean(jobData.is_pre_alert_required, true),
        is_boc_required: normalizeBoolean(jobData.is_boc_required, true),
        is_agent_debit_credit_required: normalizeBoolean(jobData.is_agent_debit_credit_required, false),
      });
    }
    if (jobData.documents) {
      const buckets = partitionDocuments(jobData.documents, jobData.name_of_executive);
      setReleaseOrderFiles(buckets.releaseOrderFiles);
      setBocFiles(buckets.bocFiles);
      setHaulageCostFiles(buckets.haulageCostFiles);
      setLoadListFiles(buckets.loadListFiles);
      setLpoFiles(buckets.lpoFiles);
      setInvoiceFiles(buckets.invoiceFiles);
      setHcsFiles(buckets.hcsFiles);
      setCroFiles(buckets.croFiles);
      setEdFiles(buckets.edFiles);
      setHaulierNoteFiles(buckets.haulierNoteFiles);
      setBankSlips(buckets.bankSlips);
      setHblFiles(buckets.hblFiles);
      setPreAlertFiles(buckets.preAlertFiles);
      setAgentDebitCreditFiles(buckets.agentDebitCreditFiles || []);
      setAttachments(buckets.attachments);
      setExecutiveDocuments(buckets.executiveDocuments || []);
      setSalesExecutiveFiles(buckets.salesExecutiveFiles || []);
      // Liner / Cross Trade: a Yes/No slot that already has files opens on Yes (see yesWhereFilesExist)
      const isLinerJob = jobData.job_type === "LINER";
      if (isLinerJob || isCrossTradeJob(jobData)) {
        form.setFieldsValue(yesWhereFilesExist(buckets, {
          is_release_order_required: "releaseOrderFiles",
          is_boc_required: "bocFiles",
          ...(!isLinerJob && {
            is_lpo_required: "lpoFiles",
            is_invoice_required: "invoiceFiles",
            is_pre_alert_required: "preAlertFiles",
            is_agent_debit_credit_required: "agentDebitCreditFiles",
          }),
        }));
      }
    }
    // Keep backend order as-is
    setApprovalHistory(jobData.approval_history || []);
    setOtherCharges(jobData.approval_details?.other_charges || []);
    setChargeInput(jobData.approval_details?.other_charges_remarks || "");
    // Saved text for the CS Other Charges box; only sent while that box is on screen (Liner, containers open)
    form.setFieldsValue({ other_charges_remarks: jobData.approval_details?.other_charges_remarks || "" });
    setRemarks(jobData.general_remarks || []);
  }, [jobData, form]);

  useEffect(() => {
    // Cross Trade: CS HODs only (same list as the CS Documents stage) for the CS HOD dropdown.
    // Other job types keep the original request.
    const params = isCrossTrade ? { params: { department_group: "CS" } } : undefined;
    apiClient.get("/accounts/liner/admin/users/hods/", params).then((res) => {
      const data = res.data?.results ?? res.data ?? [];
      setCsHodUsers(data);
    }).catch(() => {});
  }, [isCrossTrade]);

  /* ── Handlers ── */
  const getCommonPayload = (values) => {
    return buildCommonPayload(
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
      { remarks, otherCharges, jobData, includeApprovalDetails: true }
    );
  };
  // Cross Trade only (other job types' payloads unchanged): CS HOD choice from this stage;
  // with CS HOD = No no CS HOD is sent, as on the CS Documents stage.
  const withCrossTradeCsHod = (payload, values) => (isCrossTrade ? {
    ...payload,
    // CS HOD is optional: only required (and sent) when one was actually chosen
    is_cs_hod_required: csHodRequiredCT && !!values.cs_hod,
    cs_hod: csHodRequiredCT && values.cs_hod ? String(values.cs_hod) : null,
    is_pre_alert_required: isPreAlertReqCT,
    is_agent_debit_credit_required: isAgentDebitCreditReqCT,
  } : payload);

  const handleAction = async (actionType, remarksVal = "") => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    // Show rejection modal instead of direct rejection
    if (actionType === "Rejected") {
      setRejectionRemarks("");
      setRejectionModalVisible(true);
      return;
    }

    if (actionThrottleRef.current) return;
    actionThrottleRef.current = true;
    setLoading(true);
    try {
      const values = actionType === "Rejected" ? form.getFieldsValue() : await form.validateFields();
      if (actionType === "Approved") {
        const validationError = validateApprovalAction(values, {
          stage: "2", isCS: true, isCNF: false, isForwarding, isLiner, needsLpoInvoice,
          releaseOrderFiles, lpoFiles, invoiceFiles, haulageCostFiles, haulierNoteFiles, loadListFiles, edFiles,
          isCrossTrade, isReleaseOrderRequired: isROReq,
        });
        if (validationError) { message.error(validationError); setLoading(false); actionThrottleRef.current = false; return; }
        if (isCrossTrade && isAgentDebitCreditReqCT && !agentDebitCreditFiles.length) {
          message.error("Please upload required document: Agent Debit/Credit Note"); setLoading(false); actionThrottleRef.current = false; return;
        }
      }
      if (!(await confirmAction(actionType === "Submit" ? "submit" : "verify", setLoading))) return;

      let payload;
      if (actionType === "Rejected") {
        // For rejection - send only remarks
        payload = {
          remarks: remarksVal || form.getFieldValue("approvalRemarks") || "Rejected by CS"
        };
      } else {
        // For Submit/Approve - send full payload
        payload = { ...withCrossTradeCsHod(getCommonPayload(values), values), action: actionType, remarks: remarksVal || form.getFieldValue("approvalRemarks") };
      }
      
      const endpoint = actionType === "Submit" ? `/liner/sales-input/${id}/submit/` : actionType === "Approved" ? `/liner/sales-input/${id}/approve/` : `/liner/sales-input/${id}/reject/`;
      const response = await apiClient.post(endpoint, payload);
      if (response.data.status === "success") { message.success(response.data.message || "Action Performed Successfully"); setTimeout(() => navigate("/"), 1500); }
      else { message.error(response.data.message || "Action failed"); }
    } catch (err) {
      const errorMsg = err.response?.data?.message || err.errorFields?.[0]?.errors?.[0] || "Check required fields";
      message.error("Error performing action: " + errorMsg);
    } finally { actionThrottleRef.current = false; setLoading(false); }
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

    if (actionThrottleRef.current) return;
    actionThrottleRef.current = true;
    setRejectionLoading(true);
    try {
      if (!(await confirmAction("reject", setRejectionLoading))) return;
      const payload = { remarks: rejectionRemarks.trim() };
      const response = await apiClient.post(`/liner/sales-input/${id}/reject/`, payload);
      if (response.data.status === "success") {
        message.success(response.data.message || "Job rejected successfully");
        setRejectionModalVisible(false);
        setTimeout(() => navigate("/"), 1500);
      } else {
        message.error(response.data.message || "Rejection failed");
      }
    } catch (err) {
      message.error(err.response?.data?.message || "Something went wrong");
    } finally {
      actionThrottleRef.current = false;
      setRejectionLoading(false);
    }
  };

  const onFinish = async (values) => {
    if (isDocumentUploading) {
      message.warning("Please wait until document upload is complete.");
      return;
    }
    if (actionThrottleRef.current) return;
    actionThrottleRef.current = true;
    setLoading(true);
    try {
      if (!(await confirmAction("save", setLoading))) return;
      const payload = { ...withCrossTradeCsHod(getCommonPayload(values), values), status: csViewOnly ? (jobData?.status || "draft") : "submitted" };
      const response = await apiClient.patch(`/liner/sales-input/${id}/`, payload);
      if (response.data.status === "success" || response.status === 200 || response.status === 201) { message.success(response.data.message || "Job Saved Successfully"); setTimeout(() => navigate("/"), 1500); }
      else { message.error(response.data.message || "Failed to save changes"); }
    } catch (err) { message.error(err.response?.data?.message || "Internal server error"); }
    finally { actionThrottleRef.current = false; setLoading(false); }
  };

  const handleReset = () => {
    form.resetFields(); setOtherCharges([]); setRemarks([]); setAttachments([]); setBankSlips([]);
    setReleaseOrderFiles([]); setBocFiles([]); setHaulageCostFiles([]); setHaulierNoteFiles([]);
    setLoadListFiles([]); setLpoFiles([]); setInvoiceFiles([]); setHcsFiles([]); setPreAlertFiles([]); setAgentDebitCreditFiles([]);
    message.info("Form reset");
  };

  /* ── Table columns ── */
  const approvalColumns = [
    { title: "Stage", dataIndex: "stage", key: "stage" },
    { title: "Pending With", dataIndex: "pending_with", key: "pending_with", render: (pw) => pw || "N/A" },
    { title: "Updated By", dataIndex: "updated_by_user_name", key: "updated_by_user_name", render: (name, record) => (<Space direction="vertical" size={0}><ScrollSafeTooltip title={record.updated_by_user_email || null}><span>{name || record.updated_by_name || "N/A"}</span></ScrollSafeTooltip><span style={{ fontSize: 11, color: "#6b7280" }}>{record.updated_by_department || record.updated_by_role || ""}</span></Space>) },
    { title: "Status", dataIndex: "status", key: "status", render: (s) => (<Tag color={STATUS_COLOR[s] || STATUS_COLOR[s?.toLowerCase()] || "default"}>{s?.toUpperCase()}</Tag>) },
    { title: "Remarks", dataIndex: "remarks", key: "remarks", width: 320, render: (value) => <RemarksCell value={value} /> },
    { title: "Updated Date", dataIndex: "created_at", key: "created_at", render: (d) => d ? dayjs(d).tz("Asia/Dubai").format("YYYY-MM-DD HH:mm") : "N/A" },
  ];

  /* ═══════════════════════════════════════════════════════════════════════
     RENDER
  ═══════════════════════════════════════════════════════════════════════ */
  return (
    <div style={{ padding: "10px 20px", backgroundColor: "#eff8ff" }}>
      <UploadActivityContext.Provider
        value={{
          inc: () => setUploadingDocsCount((prev) => prev + 1),
          dec: () => setUploadingDocsCount((prev) => Math.max(0, prev - 1)),
          onUploaded: () => setHasUploadedDoc(true),
        }}
      >
      <LockedDocsContext.Provider value={lockedDocIds}>
      <RejectedToCsContext.Provider value={rejectedToCs}>
      <Spin spinning={loading}>
        <Form layout="vertical" form={form} onFinish={onFinish} initialValues={{ containerRows: [{}], placementRows: [{}] }}>

          {/* ════════ EXPORT DETAILS (HEADER) ════════ */}
          <Card
            className={Styles.card} bordered
            title={
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <CardHeader icon="basil:document-solid" title="EXPORT DETAILS" open={open.export} onToggle={() => toggle("export")} />
                <Space>
                  {(jobData?.is_hod_approved || isMasterMode) && !isOthers && <Tag color="success" icon={<CheckCircleOutlined />}>Sales HOD Approved</Tag>}
                  {(isExtended || isMasterMode) && (jobData?.is_cs_hod_approved || isMasterMode) && <Tag color="processing" icon={<CheckCircleOutlined />}>CS HOD Approved</Tag>}
                </Space>
              </div>
            }
          >
            <div style={{ display: open.export ? "block" : "none" }}>
              {(isLiner || isForwarding) && isJobRejected(jobData) && <RejectionReasonBox jobData={jobData} style={{ marginBottom: 12 }} />}
              <Row gutter={16}>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Number" name="export_number"><Input readOnly variant="filled" disabled={isSalesSectionLocked} /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Created Date" name="export_created_date"><Input readOnly variant="filled" disabled={isSalesSectionLocked} /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Customer Name" name="customer_name" rules={[{ required: true }]}><Input placeholder="Customer Name" disabled={isSalesSectionLocked} /></Form.Item></Col>
                {!isOthers && <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Carrier Name" name="carrier_name"><Input placeholder="Carrier Name" disabled={isSalesSectionLocked} /></Form.Item></Col>}
                {/* <Col xs={24} md={6}>
                  <Form.Item className={Styles.formLabel} label="Status">
                    <Tag color={STATUS_COLOR[jobData?.status] || STATUS_COLOR[jobData?.status?.toLowerCase()] || "default"} style={{ fontWeight: 'bold', fontSize: '13px', padding: '0 10px' }}>{(jobData?.status || "Draft").toUpperCase()}</Tag>
                  </Form.Item>
                </Col> */}
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Contact PIC" name="contact_pic"><Input placeholder="Contact PIC" disabled={isSalesSectionLocked} /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Phone No" name="phone_no"><Input placeholder="Phone No" disabled={isSalesSectionLocked} /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Email" name="email"><Input placeholder="Email" disabled={isSalesSectionLocked} /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Agent" name="agent"><Input placeholder="Agent" disabled /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Commodity" name="commodity"><Input placeholder="Commodity" disabled={isSalesSectionLocked} /></Form.Item></Col>
                <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Export Created By" name="created_by_name"><Input readOnly variant="filled" disabled /></Form.Item></Col>
              </Row>
            </div>
          </Card>

          {/* ════════ OTHERS JOB DETAILS ════════ */}
          {(isOthers || isMasterMode) && (
            <Card className={Styles.card} bordered title={<CardHeader icon="fluent:box-24-filled" title="OTHERS JOB DETAILS" open={open.others} onToggle={() => toggle("others")} />}>
              <div style={{ display: open.others ? "block" : "none" }}>
                {showDocumentUploads && (
                  <>
                    <Row gutter={16}>
                      <Col xs={24} md={6}><Form.Item label="CARRIER" name="carrier_remarks" className={Styles.formLabel}><Input placeholder="Free text carrier" disabled={isSalesSectionLocked} /></Form.Item></Col>
                      <Col xs={24} md={6}><Form.Item label="VSL/VOY" name="vessel_voyage_remarks" className={Styles.formLabel}><Input placeholder="Free text vessel/voyage" disabled={isSalesSectionLocked} /></Form.Item></Col>
                      <Col xs={24} md={6}><Form.Item label="POL (Port of Loading)" name="pol_remarks" className={Styles.formLabel}><Input placeholder="Free text POL" disabled={isSalesSectionLocked} /></Form.Item></Col>
                      <Col xs={24} md={6}><Form.Item label="POD (Port of Discharge)" name="pod_remarks" className={Styles.formLabel}><Input placeholder="Free text POD" disabled={isSalesSectionLocked} /></Form.Item></Col>
                    </Row>
                    <Row gutter={16}>
                      <Col xs={24} md={12}><Form.Item label="FREIGHT MANIFEST" className={Styles.formLabel}><DocUploadField label="Freight Manifest" files={attachments.filter(d => d.doc_type === "FREIGHT MANIFEST")} setFiles={setAttachments} color="blue" onPreview={openPreview} salesInputId={id} category="freight_manifest" docType="FREIGHT MANIFEST" disabled={isSalesSectionLocked} user={user} isAdmin={isAdminForCsUpdate} /></Form.Item></Col>
                      <Col xs={24} md={12}><Form.Item label="LOAD LIST UPLOADING" className={Styles.formLabel}><DocUploadField label="Load List" files={attachments.filter(d => d.doc_type === "LOAD LIST UPLOADING")} setFiles={setAttachments} color="gold" onPreview={openPreview} salesInputId={id} category="load_list" docType="LOAD LIST UPLOADING" disabled={isSalesSectionLocked || isLiner} user={user} isAdmin={isAdminForCsUpdate} /></Form.Item></Col>
                    </Row>
                    <Row gutter={16}>
                      <Col xs={24} md={12}><Form.Item label="TDR/Sailing Report" className={Styles.formLabel}><DocUploadField label="Sailing Report" files={attachments.filter(d => d.doc_type === "TDR/SAILING REPORT")} setFiles={setAttachments} color="green" onPreview={openPreview} salesInputId={id} category="sailing_report" docType="TDR/SAILING REPORT" disabled={isSalesSectionLocked} user={user} isAdmin={isAdminForCsUpdate} /></Form.Item></Col>
                      <Col xs={24} md={12}><Form.Item label="OTHER DOCS" className={Styles.formLabel}><DocUploadField label="Other Docs" files={attachments.filter(d => d.doc_type === "OTHER DOCS")} setFiles={setAttachments} color="purple" onPreview={openPreview} salesInputId={id} category="others" docType="OTHER DOCS" disabled={isSalesSectionLocked} user={user} isAdmin={isAdminForCsUpdate} /></Form.Item></Col>
                    </Row>
                  </>
                )}
              </div>
            </Card>
          )}

          {/* ════════ CONTAINER DETAILS ════════ */}
          {!isOthers && (
            <Card className={Styles.card} bordered title={<CardHeader icon="octicon:container-24" title="CONTAINER DETAILS" open={open.container} onToggle={() => toggle("container")} />}>
              <div style={{ display: open.container ? "block" : "none" }}>
                <Form.List name="containerRows">
                  {(fields, { add, remove }) => (
                    <>
                      {fields.map(({ key, name, ...rest }) => {
                        const rowLocked = isContainerRowLocked(name);
                        return (
                        <Row gutter={16} key={key}>
                          <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "equipment_type"]} label="Equipment Type" rules={[{ required: true }]}><EquipmentTypeSelect disabled={rowLocked} /></Form.Item></Col>
                          <Col xs={24} md={3}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quantity"]} label="Qty"><Input placeholder="Qty" disabled={rowLocked} /></Form.Item></Col>
                          <Col xs={24} md={5}><Form.Item className={Styles.formLabel} {...rest} name={[name, "category"]} label="Category"><CategorySelect disabled={rowLocked} /></Form.Item></Col>
                          <Col xs={24} md={4}><Form.Item className={Styles.formLabel} {...rest} name={[name, "quote"]} label="Quote"><TextArea placeholder="Quote" disabled={rowLocked} autoSize={{ minRows: 1 }} /></Form.Item></Col>
                          <Col xs={24} md={4}><Form.Item className={Styles.formLabel} {...rest} name={[name, "cost"]} label="Cost"><TextArea placeholder="Cost" disabled={rowLocked} autoSize={{ minRows: 1 }} /></Form.Item></Col>
                          <Col xs={24} md={3}>
                            <Form.Item className={Styles.formLabel} label=" ">
                              <Space size={8} wrap={false}>
                                <Button danger title="Delete" disabled={fields.length <= 1 || rowLocked || (isSalesSectionLocked && !!containerRowId(name))} icon={<DeleteOutlined />} onClick={() => remove(name)} />
                                {(!isSalesSectionLocked || canAddContainerRows) && <Button type="primary" title="Add" icon={<PlusOutlined />} onClick={() => add()} />}
                                {canAddContainerRows && !!containerRowId(name) && (
                                  editingContainerIds.has(containerRowId(name))
                                    ? <Button type="primary" title="Done" icon={<CheckOutlined />} onClick={() => finishContainerRowEdit(name)} />
                                    : <Button title="Edit" icon={<EditOutlined />} onClick={() => setContainerRowEditing(containerRowId(name), true)} />
                                )}
                              </Space>
                            </Form.Item>
                          </Col>
                        </Row>
                        );
                      })}
                    </>
                  )}
                </Form.List>
                <Row gutter={16} style={{ marginTop: 8 }}>
                  <Col xs={24}>
                    {canCSEditOtherCharges ? (
                      <Form.Item className={Styles.formLabel} label="Other Charges" name="other_charges_remarks">
                        {/* opens with the rows' Edit button: locked until a container row is being edited */}
                        <TextArea className={Styles.textAreaField} placeholder="Enter any additional charges or fees" autoSize={{ minRows: 2 }} disabled={editingContainerIds.size === 0} variant={editingContainerIds.size === 0 ? "filled" : "outlined"} />
                      </Form.Item>
                    ) : (
                    <Form.Item className={Styles.formLabel} label="Other Charges">
                      {isSalesSectionLocked ? (
                        <TextArea
                          className={Styles.textAreaField}
                          value={otherCharges.length ? otherCharges.join(", ") : chargeInput}
                          placeholder="No other charges"
                          disabled
                          variant="filled"
                          autoSize={{ minRows: 2 }}
                        />
                      ) : (
                        <div className={Styles.chipBox} style={{ border: '1px solid #d9d9d9', borderRadius: '4px', padding: '4px 11px', backgroundColor: '#fff' }}>
                          <Space wrap style={{ marginBottom: otherCharges.length ? 6 : 0 }}>
                            {otherCharges.map((c, i) => (<Tag key={i} closable color="cyan" onClose={() => setOtherCharges((p) => p.filter((_, j) => j !== i))}>{c}</Tag>))}
                          </Space>
                          <Input variant="borderless" placeholder="Type a charge and press Enter…" value={chargeInput} onChange={(e) => setChargeInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); const v = chargeInput.trim(); if (v && !otherCharges.includes(v)) { setOtherCharges(p => [...p, v]); setChargeInput(""); } } }} style={{ padding: 0 }} />
                        </div>
                      )}
                    </Form.Item>
                    )}
                  </Col>
                </Row>
              </div>
            </Card>
          )}

          {/* ════════ OTHER DETAILS (POL/POD etc) ════════ */}
          {(!isOthers || isMasterMode) && (
            <Card className={Styles.card} bordered title={<CardHeader icon="mingcute:ship-fill" title="OTHER DETAILS" open={open.otherDetails} onToggle={() => toggle("otherDetails")} />}>
              <div style={{ display: open.otherDetails ? "block" : "none" }}>
                <Row gutter={16}>
                  {!isOthers && (
                    <>
                      <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Port Of Loading" name="port_of_loading" rules={[{ required: true }]}><Input placeholder="Port of Loading" disabled={isSalesSectionLocked} /></Form.Item></Col>
                      <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Port Of Discharge" name="port_of_discharge" rules={[{ required: true }]}><Input placeholder="Port of Discharge" disabled={isSalesSectionLocked} /></Form.Item></Col>
                      <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Final Port Of Discharge" name="final_pod"><Input placeholder="Final Port of Discharge" disabled={isSalesSectionLocked} /></Form.Item></Col>
                    </>
                  )}
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Terms of Shipment" name="terms_of_shipment"><Select placeholder="Select Terms" allowClear disabled={isSalesSectionLocked}><Option value="prepaid">Prepaid</Option><Option value="collect">Collect</Option></Select></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Haulier Code" name="haulier_code"><Input placeholder="Enter Code" disabled={isBookingSectionLocked && !(isForwarding && currentStage === "3" && !jobData?.is_cnf_done)} /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Special Instruction if Any" name="special_instructions"><TextArea className={Styles.textAreaField} placeholder="Enter any special instructions…" autoSize={{ minRows: 2 }} disabled={isSalesSectionLocked} /></Form.Item></Col>
                  {/* Cross Trade: the Remarks the Sales Executive entered in Shipment Details (read-only, not a form field) */}
                  {isCrossTrade && <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Remarks"><TextArea className={Styles.textAreaField} placeholder="Remarks" value={getShipmentRemarks(jobData)} disabled autoSize={{ minRows: 2 }} /></Form.Item></Col>}
                  {/* <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Remarks" name="remarks"><TextArea placeholder="Enter Remarks" rows={3} disabled={isSalesSectionLocked} /></Form.Item></Col> */}
                  <Col xs={24} md={12}><Form.Item label="Executive Documents" className={Styles.formLabel}><FileChipList files={salesExecutiveFiles} disabled onPreview={(i) => openPreview(salesExecutiveFiles, i)} user={user} isAdmin={isAdminForCsUpdate} /></Form.Item></Col>
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Executive" name="name_of_executive" rules={[{ required: !isOthers, message: "Required" }]}><Input placeholder="Sales Executive" disabled={true} /></Form.Item></Col>
                  {/* Sales HOD picked at Sales Input, read-only (not a form field, so Save / Approve send the same values as before) */}
                  <Col xs={24} md={12}><Form.Item className={Styles.formLabel} label="Name of Sales HOD"><Input placeholder="Sales HOD" value={jobData?.sales_hod || ""} disabled /></Form.Item></Col>
                </Row>
                <Row gutter={16}>
                  {!isLiner && <Col xs={12} md={6} style={hiddenServiceStyle("hbl")}><Form.Item name="hbl" valuePropName="checked" noStyle><Checkbox disabled={isSalesSectionLocked}><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>{hblLabel}</span></Checkbox></Form.Item></Col>}
                  <Col xs={12} md={6} style={hiddenServiceStyle("fac")}><Form.Item name="fac" valuePropName="checked" noStyle><Checkbox disabled={isRequirementSelectorLocked || isSalesSectionLocked}><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>HCS</span></Checkbox></Form.Item></Col>
                  <Col xs={12} md={6} style={hiddenServiceStyle("documentation")}><Form.Item name="documentation" valuePropName="checked" noStyle><Checkbox disabled={isRequirementSelectorLocked || isSalesSectionLocked}><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Documentation</span></Checkbox></Form.Item></Col>
                  {/* Cross Trade has no transportation: hidden, but kept mounted so the saved value is unchanged */}
                  <Col xs={12} md={6} style={isCrossTrade ? { display: "none" } : hiddenServiceStyle("transportation")}><Form.Item name="transportation" valuePropName="checked" noStyle><Checkbox disabled={isSalesSectionLocked}><span style={{ color: "rgba(0, 0, 0, 0.88)" }}>Transportation</span></Checkbox></Form.Item></Col>
                  {noServiceSelected && <Col span={24}><span style={{ color: "rgba(0, 0, 0, 0.45)" }}>No additional services selected by Sales.</span></Col>}
                </Row>
              </div>
            </Card>
          )}

          {/* ════════ PLACEMENT DETAILS — hidden for Cross Trade, kept mounted so the saved rows are unchanged ════════ */}
          {(!isOthers || isMasterMode) && showPlacement && (
            <Card style={isCrossTrade ? { display: "none" } : undefined} className={Styles.card} bordered title={<CardHeader icon="hugeicons:delivery-truck-02" title="PLACEMENT DETAILS" open={open.placement} onToggle={() => toggle("placement")} />}>
              <div style={{ display: open.placement ? "block" : "none" }}>
                <Form.List name="placementRows">
                  {(fields, { add, remove }) => (
                    <>
                      {fields.map(({ key, name, ...restField }) => (
                        <Row key={key} gutter={16} align="middle">
                          <Col xs={24} md={4}><Form.Item {...restField} name={[name, "equipment_type"]} label="Equipment Type"><EquipmentTypeSelect disabled={isSalesSectionLocked} /></Form.Item></Col>
                          <Col xs={24} md={3}><Form.Item {...restField} name={[name, "no_of_containers"]} label="Volume"><InputNumber placeholder="Volume" precision={0} min={0} style={{ width: "100%" }} disabled={isSalesSectionLocked} /></Form.Item></Col>
                          <Col xs={24} md={4}><Form.Item {...restField} name={[name, "category"]} label="Category"><CategorySelect disabled={isSalesSectionLocked} /></Form.Item></Col>
                          <Col xs={24} md={4}><Form.Item {...restField} name={[name, "placement_time"]} label="Date/Time"><DatePicker showTime format="DD-MM-YYYY HH:mm" style={{ width: "100%" }} disabled={placementLocked} /></Form.Item></Col>
                          <Col xs={24} md={4}><Form.Item {...restField} name={[name, "pickup_location"]} label="Pickup/Delivery"><Input placeholder="Location" disabled={placementLocked} /></Form.Item></Col>
                          <Col xs={24} md={3}><Form.Item {...restField} name={[name, "special_remarks"]} label="Remarks"><TextArea placeholder="Remarks" disabled={placementLocked} autoSize={{ minRows: 1 }} /></Form.Item></Col>
                          <Col xs={24} md={2}><Button danger disabled={fields.length <= 1 || isSalesSectionLocked} icon={<DeleteOutlined />} onClick={() => remove(name)} style={{ marginTop: '1.8rem' }} /></Col>
                        </Row>
                      ))}
                      {!isSalesSectionLocked && <Button type="dashed" onClick={() => add()} block icon={<Icon icon="mdi:plus" />}>Add Placement Detail</Button>}
                    </>
                  )}
                </Form.List>
              </div>
            </Card>
          )}

          {/* ════════ BOOKING DETAILS ════════ */}
          <Card className={Styles.card} bordered title={<CardHeader icon="mdi:anchor" title="BOOKING DETAILS" open={open.booking} onToggle={() => toggle("booking")} />}>
              <div style={{ display: open.booking ? "block" : "none" }}>
                <Row gutter={16}>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="AFSYS Job No." name="afsys_job_no" rules={[{ required: true, message: "Required" }]}><Input placeholder="Afsys Job No." disabled={isBookingSectionLocked} /></Form.Item></Col>
                  {/* Vessel & Voyage stay open to CS alongside the ETA fields — the carrier keeps changing them after the booking is confirmed. */}
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Vessel" name="booking_vessel" rules={[{ required: true, message: "Required" }]}><Input placeholder="Booking Vessel" disabled={false} /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Voyage" name="booking_voyage" rules={[{ required: true, message: "Required" }]}><Input placeholder="Booking Voyage" disabled={false} /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Vessel ETA Date" name="vessel_eta" rules={[{ required: true, message: "Required" }]}><DatePicker format="DD-MM-YYYY" style={{ width: "100%" }} disabled={isBookingSectionLocked} /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item label="Release ETA" name="vsl_initial_eta" className={Styles.formLabel} rules={[{ required: true, message: "Required" }]}><DatePicker style={{ width: '100%' }} disabled={isBookingSectionLocked} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item label={isLiner ? "Actual ETA" : "Latest ETA"} name="vsl_latest_eta" className={Styles.formLabel} rules={[{ required: false, message: "Required" }]}><DatePicker style={{ width: '100%' }} disabled={false} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item label="ETD" name="vsl_etd" className={Styles.formLabel}><DatePicker style={{ width: '100%' }} disabled={false} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item label="POD ETA" name="pod_eta" className={Styles.formLabel} rules={[{ required: false, message: "Required" }]}><DatePicker style={{ width: '100%' }} disabled={false} format="DD-MM-YYYY" /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Reference No./ BL No." name="booking_ref_no" rules={[{ required: true, message: "Required" }]}><Input placeholder="Booking Reference No./ BL No." disabled={isBookingSectionLocked} /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Load List Cut-Off Date & Time" name="ll_cut_off_datetime"><DatePicker showTime format="DD-MM-YYYY HH:mm" style={{ width: "100%" }} disabled={false} /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="SI Cut-Off Date & Time" name="si_cut_off_date"><DatePicker showTime format="DD-MM-YYYY HH:mm" style={{ width: "100%" }} disabled={false} /></Form.Item></Col>
                  <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Booking Remarks" name="booking_remarks"><TextArea className={Styles.noResize} autoSize={{ minRows: 1 }} disabled={isBookingSectionLocked} /></Form.Item></Col>

                  {/* Workflow Configuration — Cross Trade and Liner both use the Gate/DocSlot UI
                      below for RO/BOC instead; this plain box is now only for the switches that
                      still apply to other job types (or to Liner in admin master mode). */}
                  {!isCrossTrade && isMasterMode && (
                    <Col span={24}>
                      <div className={Styles.workflowConfigBox}>
                        <div className={Styles.workflowConfigHeader}>
                          <Typography.Text strong style={{ fontSize: 13, color: '#4b5563' }}>
                            Workflow Configuration
                          </Typography.Text>
                          <Typography.Text style={{ fontSize: 12, color: '#ff4d4f' }}>
                            (Action Required)
                          </Typography.Text>
                        </div>
                        <Row gutter={16}>
                          {!isLiner && <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Payment Req?" name="is_payment_processing_required" valuePropName="checked"><Switch checkedChildren="Yes" unCheckedChildren="No" disabled={isRequirementSelectorLocked} /></Form.Item></Col>}
                          <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label={`${loadListLabel} Req?`} name="is_load_list_required" valuePropName="checked"><Switch checkedChildren="Yes" unCheckedChildren="No" disabled={isRequirementSelectorLocked} /></Form.Item></Col>
                          <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Haulier Note Req?" name="is_haulier_note_required" valuePropName="checked"><Switch checkedChildren="Yes" unCheckedChildren="No" disabled={isRequirementSelectorLocked} /></Form.Item></Col>
                        </Row>
                      </div>
                    </Col>
                  )}
                </Row>

       
                {!isCrossTrade && !isLiner && (showDocumentUploads || showROBOCForCS) && (
                  <Row gutter={16}>
                    <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label={<span>Release Order(s){isStage2 && <span style={{ color: "#ff4d4f" }}>*</span>}</span>}><DocUploadField label="Release Order" files={releaseOrderFiles} setFiles={setReleaseOrderFiles} color="blue" onPreview={openPreview} salesInputId={id} category="booking" docType="Release Order" disabled={releaseOrderDisabled} restrictionMessage={releaseOrderRestrictionMessage} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                    <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="BOC Attachment"><DocUploadField label="BOC" files={bocFiles} setFiles={setBocFiles} color="volcano" onPreview={openPreview} salesInputId={id} category="booking" docType="BOC" disabled={bocDisabled} restrictionMessage={bocRestrictionMessage} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                  </Row>
                )}

                {isLiner && (
                  <Gate title="Release Order & BOC" description="Answer Yes or No for each document. Uploads open when the answer is Yes.">
                    <DocSlot
                      label={<span>Release Order(s){isStage2 && isROReq && <span style={{ color: "#ff4d4f" }}>*</span>}</span>}
                      rule={isROReq ? "required" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch name="is_release_order_required" disabled={isRequirementSelectorLocked} hasFiles={releaseOrderFiles.length > 0} /> }}
                      hint={isROReq && releaseOrderFiles.length > 0 ? YES_LOCKED_HINT : !isROReq ? "Not needed. Choose Yes to upload." : null}
                    >
                      {(showDocumentUploads || showROBOCForCS)
                        ? <DocUploadField label="Release Order" files={releaseOrderFiles} setFiles={setReleaseOrderFiles} color="blue" onPreview={openPreview} salesInputId={id} category="booking" docType="Release Order" disabled={releaseOrderDisabled} allowAnyDelete restrictionMessage={releaseOrderRestrictionMessage} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                        : <FileChipList files={releaseOrderFiles} disabled onPreview={(i) => openPreview(releaseOrderFiles, i)} user={user} isAdmin={isAdmin} />}
                    </DocSlot>
                    <DocSlot
                      label="BOC Attachment"
                      rule={isBOCReq ? "required" : "notRequired"}
                      toggle={{ label: "Required?", node: <RequirementSwitch name="is_boc_required" disabled={isRequirementSelectorLocked} hasFiles={bocFiles.length > 0} /> }}
                      hint={isBOCReq && bocFiles.length > 0 ? YES_LOCKED_HINT : !isBOCReq ? "Not needed. Choose Yes to upload." : null}
                    >
                      {(showDocumentUploads || showROBOCForCS)
                        ? <DocUploadField label="BOC" files={bocFiles} setFiles={setBocFiles} color="volcano" onPreview={openPreview} salesInputId={id} category="booking" docType="BOC" disabled={bocDisabled} allowAnyDelete restrictionMessage={bocRestrictionMessage} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                        : <FileChipList files={bocFiles} disabled onPreview={(i) => openPreview(bocFiles, i)} user={user} isAdmin={isAdmin} />}
                    </DocSlot>
                  </Gate>
                )}

                {/* Liner: CNF documents stay off this page for CS (as when CS fills it in); only master/view-all mode shows them */}
                {(!isLiner || isMasterMode) && showDocumentUploads && !hideCnfFromCS && (
                  <>
                    <Row gutter={16}>
                      <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Haulage Cost Sheet"><DocUploadField label="Haulage Cost" files={haulageCostFiles} setFiles={setHaulageCostFiles} color="orange" onPreview={openPreview} salesInputId={id} category="booking" docType="Haulage Cost" disabled={isCNFUploadLocked} restrictionMessage={isLiner ? "CNF is allowed to upload it" : null} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} /></Form.Item></Col>
                      <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="Haulier Note"><DocUploadField label="Haulier Note" files={haulierNoteFiles} setFiles={setHaulierNoteFiles} color="geekblue" onPreview={openPreview} salesInputId={id} category="booking" docType="Haulage Note" disabled={isCNFUploadLocked || !haulierNoteEnabled} restrictionMessage={isCNFUploadLocked ? null : !haulierNoteEnabled ? "Haulier Note uploading is disabled until the requirement is turned on." : isLiner ? "CNF is allowed to upload it" : null} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} /></Form.Item></Col>
                    </Row>
                    <Row gutter={16}>
                      <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label="ED"><DocUploadField label="ED" files={edFiles} setFiles={setEdFiles} color="geekblue" onPreview={openPreview} salesInputId={id} category="financial" docType="ED" disabled={isEDUploadLocked} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} /></Form.Item></Col>
                      <Col xs={24} md={6}><Form.Item className={Styles.formLabel} label={loadListLabel}><DocUploadField label={loadListLabel} files={loadListFiles} setFiles={setLoadListFiles} color="gold" onPreview={openPreview} salesInputId={id} category="booking" docType="Load List" disabled={!isLLReq || !jobData?.is_hod_approved || isCNFUploadLocked} restrictionMessage={isCNFUploadLocked ? null : !isLLReq ? "Load List upload is disabled until the requirement is turned on." : isLiner && jobData?.is_hod_approved ? "CNF is allowed to upload it" : null} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} /></Form.Item></Col>
                    </Row>
                    <Row gutter={16}>
                      <Col xs={24} md={24}><Form.Item className={Styles.formLabel} label="CNF Remarks" name="cnf_remarks"><TextArea disabled={isCNFUploadLocked} autoSize={{ minRows: 2 }} /></Form.Item></Col>
                    </Row>
                  </>
                )}
              </div>
            </Card>

          {/* ════════ CROSS TRADE DOCUMENTS (Release Order, BOC, LPO and Invoice editable together) ════════ */}
          {isCrossTrade && (
            <CrossTradeDocuments open={open.crossTradeDocs} onToggle={() => toggle("crossTradeDocs")}>
              <Gate title="Release Order & BOC" description="Answer Yes or No for each document. Uploads open when the answer is Yes.">
                <DocSlot
                  label="Release Order(s)"
                  rule={isROReq ? "required" : "notRequired"}
                  toggle={{ label: "Required?", node: <RequirementSwitch name="is_release_order_required" disabled={isRequirementSelectorLocked} hasFiles={releaseOrderFiles.length > 0} /> }}
                  hint={isROReq && releaseOrderFiles.length > 0 ? YES_LOCKED_HINT : !isROReq ? "Not needed. Choose Yes to upload." : null}
                >
                  {(showDocumentUploads || showROBOCForCS)
                    ? <DocUploadField label="Release Order" files={releaseOrderFiles} setFiles={setReleaseOrderFiles} color="blue" onPreview={openPreview} salesInputId={id} category="booking" docType="Release Order" disabled={releaseOrderDisabled} restrictionMessage={releaseOrderRestrictionMessage} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                    : <FileChipList files={releaseOrderFiles} disabled onPreview={(i) => openPreview(releaseOrderFiles, i)} user={user} isAdmin={isAdmin} />}
                </DocSlot>
                <DocSlot
                  label="BOC Attachment"
                  rule={isBOCReq ? "required" : "notRequired"}
                  toggle={{ label: "Required?", node: <RequirementSwitch name="is_boc_required" disabled={isRequirementSelectorLocked} hasFiles={bocFiles.length > 0} /> }}
                  hint={isBOCReq && bocFiles.length > 0 ? YES_LOCKED_HINT : !isBOCReq ? "Not needed. Choose Yes to upload." : null}
                >
                  {(showDocumentUploads || showROBOCForCS)
                    ? <DocUploadField label="BOC" files={bocFiles} setFiles={setBocFiles} color="volcano" onPreview={openPreview} salesInputId={id} category="booking" docType="BOC" disabled={crossTradeBocUploadDisabled} restrictionMessage={bocRestrictionMessage} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                    : <FileChipList files={bocFiles} disabled onPreview={(i) => openPreview(bocFiles, i)} user={user} isAdmin={isAdmin} />}
                </DocSlot>
              </Gate>
              <Gate title="LPO, Invoice & CS HOD" description="CS HOD is optional. Select one if LPO or Invoice needs approval; leave it blank to skip CS HOD approval.">
                <DocSlot
                  label="LPO"
                  rule={isLpoReqCT ? "required" : "notRequired"}
                  toggle={{ label: "Required?", node: <RequirementSwitch name="is_lpo_required" disabled={isRequirementSelectorLocked} hasFiles={lpoFiles.length > 0} /> }}
                  hint={isLpoReqCT && lpoFiles.length > 0 ? YES_LOCKED_HINT : !isLpoReqCT ? "Not needed. Choose Yes to upload." : null}
                >
                  {(showDocumentUploads || showROBOCForCS)
                    ? <DocUploadField label="LPO" files={lpoFiles} setFiles={setLpoFiles} color="cyan" onPreview={openPreview} salesInputId={id} category="financial" docType="LPO" disabled={baseLocked || !isLpoReqCT} restrictionMessage={!isLpoReqCT ? "LPO upload is disabled until the requirement is turned on." : null} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(lpoFiles)} showStatus />
                    : <FileChipList files={lpoFiles} disabled onPreview={(i) => openPreview(lpoFiles, i)} user={user} isAdmin={isAdmin} />}
                </DocSlot>
                <DocSlot
                  label="Invoice"
                  rule={isInvoiceReqCT ? "required" : "notRequired"}
                  toggle={{ label: "Required?", node: <RequirementSwitch name="is_invoice_required" disabled={isRequirementSelectorLocked} hasFiles={invoiceFiles.length > 0} /> }}
                  hint={isInvoiceReqCT && invoiceFiles.length > 0 ? YES_LOCKED_HINT : !isInvoiceReqCT ? "Not needed. Choose Yes to upload." : null}
                >
                  {(showDocumentUploads || showROBOCForCS)
                    ? <DocUploadField label="Invoice" files={invoiceFiles} setFiles={setInvoiceFiles} color="purple" onPreview={openPreview} salesInputId={id} category="financial" docType="Invoice" disabled={baseLocked || !isInvoiceReqCT} restrictionMessage={!isInvoiceReqCT ? "Invoice upload is disabled until the requirement is turned on." : null} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} additionalFiles={getAdditionalDocs(invoiceFiles)} showStatus />
                    : <FileChipList files={invoiceFiles} disabled onPreview={(i) => openPreview(invoiceFiles, i)} user={user} isAdmin={isAdmin} />}
                </DocSlot>
                <DocSlot
                  label="CS HOD Approval"
                  rule={csHodRequiredCT ? "optional" : "notRequired"}
                  toggle={{ label: "Required?", node: <RequirementSwitch value={csHodRequiredCT && csHodSelectedCT} /> }}
                  hint={csHodRequiredCT
                    ? "Optional — select a CS HOD only if approval is needed."
                    : "Not required — LPO, Invoice and Agent Debit/Credit Note are all No."}
                >
                  {csHodRequiredCT && (
                    <Form.Item name="cs_hod">
                      <Select placeholder="Select CS HOD" allowClear showSearch optionFilterProp="label" options={csHodOptions} optionRender={renderUserOption} labelRender={renderUserLabel(csHodOptions)} disabled={isRequirementSelectorLocked || isMasterMode} />
                    </Form.Item>
                  )}
                </DocSlot>
                {/* Uploaded straight away like the other slots on this page; sent with Save / Verify as before */}
                <DocSlot
                  label="Pre-Alert"
                  toggle={{ label: "Required?", node: <RequirementSwitch name="is_pre_alert_required" disabled={isRequirementSelectorLocked} hasFiles={preAlertFiles.length > 0} /> }}
                  hint={isPreAlertReqCT && preAlertFiles.length > 0 ? YES_LOCKED_HINT : !isPreAlertReqCT ? "Not needed. Choose Yes to upload." : null}
                >
                  {(showDocumentUploads || showROBOCForCS)
                    ? <DocUploadField label="Pre-Alert" files={preAlertFiles} setFiles={setPreAlertFiles} color="cyan" onPreview={openPreview} salesInputId={id} category="booking" docType="Pre-Alert" disabled={baseLocked || !isPreAlertReqCT} restrictionMessage={!isPreAlertReqCT ? "Pre-Alert upload is disabled until the requirement is turned on." : null} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                    : <FileChipList files={preAlertFiles} disabled onPreview={(i) => openPreview(preAlertFiles, i)} user={user} isAdmin={isAdmin} />}
                </DocSlot>
                {/* HBL / HCS can only be uploaded when the Sales Executive ticked them; HBL is hidden
                    when not ticked unless files were already uploaded */}
                {(hblFlag || hblFiles.length > 0) && (
                  <DocSlot label={hblLabel} rule={hblFlag ? undefined : "notRequired"}>
                    {(showDocumentUploads || showROBOCForCS)
                      ? <DocUploadField label={hblLabel} files={hblFiles} setFiles={setHblFiles} color="blue" onPreview={openPreview} salesInputId={id} category="financial" docType="HBL" disabled={baseLocked || !hblFlag} restrictionMessage={hblFlag ? null : NOT_SELECTED_BY_SALES} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                      : <FileChipList files={hblFiles} disabled onPreview={(i) => openPreview(hblFiles, i)} user={user} isAdmin={isAdmin} />}
                  </DocSlot>
                )}
                <DocSlot label="HCS" rule={facFlag ? undefined : "notRequired"}>
                  {(showDocumentUploads || showROBOCForCS)
                    ? <DocUploadField label="HCS" files={hcsFiles} setFiles={setHcsFiles} color="magenta" onPreview={openPreview} salesInputId={id} category="financial" docType="HCS" disabled={baseLocked || !facFlag} restrictionMessage={facFlag ? null : NOT_SELECTED_BY_SALES} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                    : <FileChipList files={hcsFiles} disabled onPreview={(i) => openPreview(hcsFiles, i)} user={user} isAdmin={isAdmin} />}
                </DocSlot>
                <DocSlot
                  label="Agent Debit/Credit Note"
                  rule={isAgentDebitCreditReqCT ? "required" : "notRequired"}
                  hint={!isAgentDebitCreditReqCT ? "Not needed. Choose Yes to upload." : !agentDebitCreditFiles.length ? "Must be uploaded before you submit." : YES_LOCKED_HINT}
                  warn={isAgentDebitCreditReqCT && !agentDebitCreditFiles.length}
                  toggle={{ label: "Required?", node: <RequirementSwitch name="is_agent_debit_credit_required" disabled={isRequirementSelectorLocked} hasFiles={agentDebitCreditFiles.length > 0} /> }}
                >
                  {(showDocumentUploads || showROBOCForCS)
                    ? <DocUploadField label="Agent Debit/Credit Note" files={agentDebitCreditFiles} setFiles={setAgentDebitCreditFiles} color="orange" onPreview={openPreview} salesInputId={id} category="financial" docType="Agent Debit/Credit Note" disabled={baseLocked || !isAgentDebitCreditReqCT} isMasterMode={isMasterMode} user={user} isAdmin={isAdmin} />
                    : <FileChipList files={agentDebitCreditFiles} disabled onPreview={(i) => openPreview(agentDebitCreditFiles, i)} user={user} isAdmin={isAdmin} />}
                </DocSlot>
              </Gate>
            </CrossTradeDocuments>
          )}

          {/* ════════ DOCUMENTS (LPO / INVOICE) ════════ */}
          {/* {showDocumentUploads && (jobData?.job_type !== "OTHERS" || isMasterMode) && (
            <Card className={Styles.card} bordered title={<CardHeader icon="mdi:file-document-outline" title="DOCUMENTS" open={open.documents} onToggle={() => toggle("documents")} />}>
              <div style={{ display: open.documents ? "block" : "none" }}>
                <Row gutter={16}>
                  {(isPaymentReq || isLiner) && (
                    <>
                      <Col xs={24} md={8}><Form.Item className={Styles.formLabel} label={<span>LPO {needsLpoInvoice && <span style={{ color: "#ff4d4f" }}>*</span>}</span>}><DocUploadField label="LPO" files={lpoFiles} setFiles={setLpoFiles} color="cyan" onPreview={openPreview} salesInputId={id} category="financial" docType="LPO" disabled={isCSUploadLocked} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} additionalFiles={getAdditionalDocs(lpoFiles)} showStatus /></Form.Item></Col>
                      <Col xs={24} md={8}><Form.Item className={Styles.formLabel} label={<span>INVOICE {needsLpoInvoice && <span style={{ color: "#ff4d4f" }}>*</span>}</span>}><DocUploadField label="Invoice" files={invoiceFiles} setFiles={setInvoiceFiles} color="purple" onPreview={openPreview} salesInputId={id} category="financial" docType="Invoice" disabled={isCSUploadLocked} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} additionalFiles={getAdditionalDocs(invoiceFiles)} showStatus /></Form.Item></Col>
                    </>
                  )}
                  {!isLiner && (isMasterMode || hblFlag) && (
                    <Col xs={24} md={8}><Form.Item className={Styles.formLabel} label={hblLabel}><DocUploadField label={hblLabel} files={hblFiles} setFiles={setHblFiles} color="blue" onPreview={openPreview} salesInputId={id} category="financial" docType="HBL" disabled={isCSUploadLocked} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} /></Form.Item></Col>
                  )}
                  {!isLiner && (
                    <Col xs={24} md={8}><Form.Item className={Styles.formLabel} label="CS HOD" name="cs_hod" rules={[{ required: needsLpoInvoice, message: "Required" }]}><Select placeholder="Select CS HOD" allowClear showSearch optionFilterProp="label" options={csHodOptions} optionRender={renderUserOption} labelRender={renderUserLabel(csHodOptions)} disabled={isCSUploadLocked || isMasterMode} /></Form.Item></Col>
                  )}
                  {facFlag && (
                    <Col xs={24} md={8}><Form.Item className={Styles.formLabel} label="HCS"><DocUploadField label="HCS" files={hcsFiles} setFiles={setHcsFiles} color="magenta" onPreview={openPreview} salesInputId={id} category="financial" docType="HCS" disabled={isCSUploadLocked} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} /></Form.Item></Col>
                  )}
                  {(documentationFlag || isLiner || isForwarding || isCrossTrade) && (
                    <Col xs={24} md={8}><Form.Item className={Styles.formLabel} label="Pre-Alert"><DocUploadField label="Pre-Alert" files={preAlertFiles} setFiles={setPreAlertFiles} color="cyan" onPreview={openPreview} salesInputId={id} category="booking" docType="Pre-Alert" disabled={isCSUploadLocked} user={user} isAdmin={isAdmin} isMasterMode={isMasterMode} /></Form.Item></Col>
                  )}
                </Row>
              </div>
            </Card>
          )} */}

          {/* ════════ ATTACHMENTS AND COMMENTS ════════ */}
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
                          {authorName && <Typography.Text style={{ fontSize: '12px', fontWeight: 500, color: '#4b5563', display: 'block', marginTop: 6 }}>— {authorName} {r.date ? `on ${dayjs(r.date).tz("Asia/Dubai").format("DD MMM YY HH:mm")}` : ""}</Typography.Text>}
                        </div>
                      );
                    })}
                    {remarks.length === 0 && <Typography.Text type="secondary" style={{ fontStyle: 'italic', fontSize: 12 }}>No general remarks yet.</Typography.Text>}
                  </div>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>ADD REMARK</Typography.Text>
                  <TextArea value={newRemark} onChange={(e) => setNewRemark(e.target.value)} placeholder="Enter your remarks here…" autoSize={{ minRows: 3, maxRows: 8 }} style={{ marginBottom: 12 }} />
                  <Button type="primary" onClick={() => { if (newRemark.trim()) { setRemarks(p => [...p, createRemark(newRemark, user)]); setNewRemark(""); } }} icon={<PlusOutlined />}>Add Remark</Button>
                </Col>
                <Col xs={24} md={12}>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#4b5563' }}>ATTACHMENTS</Typography.Text>
                  <DocUploadField label="Attachment" files={attachments.filter(d => d.doc_type === "Attachment")} setFiles={setAttachments} color="blue" onPreview={openPreview} salesInputId={id} category="attachments" docType="Attachment" user={user} isAdmin={isAdminForCsUpdate} disabled={isOthers} />
                  {/* OTHERS only: Sales Input saves its attachments as doc_type "Sales Executive" and the Executive Documents card is hidden for OTHERS; shown read-only so edits here can't drift from salesExecutiveFiles */}
                  {isOthers && salesExecutiveFiles.length > 0 && <FileChipList files={salesExecutiveFiles} disabled onPreview={(i) => openPreview(salesExecutiveFiles, i)} user={user} isAdmin={isAdminForCsUpdate} />}
                </Col>
              </Row>
            </div>
          </Card>

          {/* ════════ APPROVAL STATUS (HISTORY) ════════ */}
          <Card className={Styles.card} bordered title={<CardHeader icon="mdi:check-decagram-outline" title="APPROVAL STATUS & HISTORY" open={open.approvalStatus} onToggle={() => toggle("approvalStatus")} />}>
            <div style={{ display: open.approvalStatus ? "block" : "none" }}>
              <Table dataSource={approvalHistory} columns={approvalColumns} rowKey="id" pagination={false} size="small" scroll={{ x: 'max-content' }} />
              {!isTerminal && !csViewOnly && canApprove && (
                <div style={{ marginTop: 16, padding: 16, backgroundColor: "#fff", borderRadius: 12, border: "1px solid #e0e7ff", boxShadow: "0 2px 8px rgba(0,0,0,0.05)" }}>
                  <Typography.Text strong style={{ display: "block", marginBottom: 12, color: "#1f2937" }}>Approval Remarks</Typography.Text>
                  <Form.Item name="approvalRemarks"><TextArea placeholder="Enter remarks for approval/rejection..." rows={3} style={{ borderRadius: 8 }} /></Form.Item>
                </div>
              )}
            </div>
          </Card>

          {isHalted && (
            <Alert
              message="WORKFLOW HALTED"
              description="System Check: Pending Documentation or blocked status."
              type="error" showIcon style={{ marginTop: 16, marginBottom: 16 }}
            />
          )}

          {/* ════════ APPROVER BUTTONS ════════ */}
          {!isTerminal && !csViewOnly && canApprove && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, flexWrap: "wrap", width: "100%", marginTop: "24px", paddingBottom: jobData?.is_cs_updated ? 0 : "40px" }}>
              {!isStage2ButtonsHidden && !isCSDoneWaitingHOD && (
                <>
                  <Button type="primary" size="large" onClick={() => handleAction("Approved")} icon={<Icon icon="mdi:check-circle" />} loading={loading} disabled={isHalted || isDocumentUploading || loading} style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600', backgroundColor: "#10b981", borderColor: "#10b981" }}>
                    Verify & Confirm (CS)
                  </Button>
                  <Button danger size="large" onClick={() => handleAction("Rejected")} icon={<Icon icon="mdi:close-circle" />} loading={loading} disabled={isHalted || isDocumentUploading || loading} style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}>
                    Reject
                  </Button>
                </>
              )}
              {!jobData?.is_cs_updated && (
                <Button size="large" onClick={() => confirmLeave(navigate)} icon={<Icon icon="mdi:close" />} style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}>
                  Cancel
                </Button>
              )}
            </div>
          )}

          {/* ════════ BOTTOM BUTTONS ════════ */}
          {/* Forwarding job closed (Sales HOD rejected / Sales Executive closed it): view only, no Save / Cancel */}
          {!isMasterMode && !csViewOnly && !(isForwarding && !_userIsAdmin && isTerminal) && ((!canApprove && !isSalesSectionLocked) || jobData?.is_cs_updated) && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, flexWrap: "wrap", width: "100%", marginTop: "24px", paddingBottom: "40px" }}>
              <Button htmlType="submit" size="large" icon={<Icon icon="mdi:content-save-outline" />} loading={loading} disabled={isDocumentUploading || loading} style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}>
                Save
              </Button>
              <Button size="large" onClick={() => confirmLeave(navigate)} icon={<Icon icon="mdi:close" />} style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}>
                Cancel
              </Button>
            </div>
          )}

          {/* ════════ AFTER VERIFY & CONFIRM: only Save (Placement Details / Liner containers) and Cancel ════════ */}
          {!isMasterMode && csViewOnly && !isTerminal && (
            <div style={{ display: "flex", justifyContent: "center", gap: 16, flexWrap: "wrap", width: "100%", marginTop: "24px", paddingBottom: "40px" }}>
              {((canEditPlacement && showPlacement) || linerContainersOpenAfterVerify) && (
                <Button htmlType="submit" size="large" icon={<Icon icon="mdi:content-save-outline" />} loading={loading} disabled={isDocumentUploading || loading} style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}>
                  Save
                </Button>
              )}
              <Button size="large" onClick={() => confirmLeave(navigate)} icon={<Icon icon="mdi:close" />} style={{ borderRadius: 8, height: 48, padding: "0 40px", fontSize: 16, fontWeight: '600' }}>
                Cancel
              </Button>
            </div>
          )}

          {/* ════════ PREVIEW MODAL ════════ */}
          <Modal open={previewVisible} footer={null} title="Attachments" onCancel={() => setPreviewVisible(false)} width="90%" style={{ top: 20 }} styles={{ body: { height: "87vh", padding: 0 } }} destroyOnClose>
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
                placeholder="Enter rejection reason (e.g., 'Document missing', 'Information incomplete', etc.)"
                value={rejectionRemarks}
                onChange={(e) => setRejectionRemarks(e.target.value)}
                style={{ borderRadius: 4 }}
              />
              <p style={{ fontSize: 12, color: "#666", marginTop: 8 }}>This reason will be visible to the sales team for corrections.</p>
            </div>
          </Modal>
        </Form>
      </Spin>
      </RejectedToCsContext.Provider>
      </LockedDocsContext.Provider>
      </UploadActivityContext.Provider>
    </div>
  );
};

/* ── Wrap with guard ── */
const CsUpdate = () => (
  <ProtectedApprovalRoute routeKey="cs-update">
    {({ jobData, user }) => <CsUpdatePage jobData={jobData} user={user} />}
  </ProtectedApprovalRoute>
);

export default CsUpdate;
