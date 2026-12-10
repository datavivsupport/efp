import { useState, useEffect, useRef, useCallback } from "react";
import { useSelector } from "react-redux";
import apiClient from "../../api/apiclient";
import dayjs from "../../dayjs-config";
import { message, Tag, Select, Input, Button, DatePicker } from "antd";
import CommonTable from "../Commontable/Commontable";
import useReportExport from "./useReportExport";
import { Icon } from "@iconify/react";
import { resolveApprovalRoute } from "../Approval/utils/resolveApprovalRoute";
import EquipmentTypeSelect from "../SalesInput/EquipmentType";
import { ClampedText } from "../ScrollSafeTooltip";

const { Option } = Select;

const EMPTY_FILTERS = {
  jobType: "",
  exportNumber: "",
  createdAtFrom: null,
  createdAtTo: null,
  createdBy: "",
  carrier: "",
  customerName: "",
  afsysJobNo: "",
  bookingRef: "",
  salesHod: "",
  csHod: "",
  salesHodApproved: "",
  csHodApproved: "",
  pol: "",
  fpod: "",
  pendingWith: "all",
  status: "",
  bookingVessel: "",
  bookingVoyage: "",
  vslVoy: "",
  loadList: "",
  transportation: "",
  cnfInvolved: "",
  equipmentType: "",
  roAttached: "",
  roRemarks: "",
};

// A job status as the Overview page shows it: "submitted" is PENDING, the rest in capitals,
// with the same tag colours (DmsDashboard/dashboardModel.js approvalStatus).
const statusLabel = (status) => {
  const value = String(status || "");
  return value.toLowerCase() === "submitted" ? "PENDING" : value.toUpperCase();
};
const statusColor = (status) =>
  status === "approved" ? "green" : status === "submitted" ? "orange" : status === "draft" ? "default" : "red";

// [saved status sent to the filter, label]: the labels the Overview page shows
const STATUS_OPTIONS = [
  "submitted", "approved", "rejected", "CS-REJECTED", "CNF-REJECTED", "CSHOD-REJECTED",
  "ACCOUNTS-REJECTED", "REJECTED-CLOSED", "STOPPED", "draft",
].map((value) => [value, statusLabel(value)]);


// Text searches match part of the value (backend icontains) once at least this many
// characters are typed; shorter input is not sent, the same as an empty box.
const MIN_SEARCH_LENGTH = 3;

const searchValue = (v) => {
  const trimmed = String(v || "").trim();
  return trimmed.length >= MIN_SEARCH_LENGTH ? trimmed : "";
};

// [filter state key, query param] for every free-text search box
const TEXT_SEARCH_PARAMS = [
  ["exportNumber", "export_number"],
  ["carrier", "carrier"],
  ["customerName", "customer_name"],
  ["afsysJobNo", "afsys_job_no"],
  ["bookingRef", "booking_ref"],
  ["pol", "pol"],
  ["fpod", "fpod"],
  ["bookingVessel", "booking_vessel"],
  ["bookingVoyage", "booking_voyage"],
  ["vslVoy", "vsl_voy"],
  ["roRemarks", "ro_remarks"],
];

const buildFilterParams = (f = {}) => {
  const params = {};
  // The Report's own Pending With: at Pending Docs it names the teams the Overview's
  // "Pending Documents" cards count the job for, so the counts match the cards.
  if (f.pendingWith && f.pendingWith !== "all") params.report_pending_with = f.pendingWith;
  if (f.jobType) params.job_type = f.jobType;

  if (f.createdAtFrom) params.export_created_date_gte = dayjs(f.createdAtFrom).format("YYYY-MM-DD");
  if (f.createdAtTo) params.export_created_date_lte = dayjs(f.createdAtTo).format("YYYY-MM-DD");
  TEXT_SEARCH_PARAMS.forEach(([key, param]) => {
    const value = searchValue(f[key]);
    if (value) params[param] = value;
  });
  // Created By matches the creator's full email exactly (two people can share a name).
  const createdByEmail = String(f.createdBy || "").trim();
  if (createdByEmail) params.created_by = createdByEmail;
  // Sales HOD / CS HOD match the full name or email exactly (case ignored), not a part of it,
  // and give the same jobs as that HOD's Overview.
  const salesHodExact = String(f.salesHod || "").trim();
  if (salesHodExact) params.sales_hod_name = salesHodExact;
  const csHodExact = String(f.csHod || "").trim();
  if (csHodExact) params.cs_hod_name = csHodExact;
  // "Approved By Me" as the Overview counts it: the job is past that HOD's step right now.
  if (f.salesHodApproved) params.sales_hod_approved = f.salesHodApproved;
  if (f.csHodApproved) params.cs_hod_approved = f.csHodApproved;
  if (f.status) params.status = f.status;
  if (f.loadList) params.load_list = f.loadList;
  if (f.transportation) params.transportation = f.transportation;
  // CNF is part of the job, by the CNF Team Overview's rule (not Transportation alone)
  if (f.cnfInvolved) params.cnf_involved = f.cnfInvolved;
  if (f.equipmentType) params.equipment_type = f.equipmentType;
  if (f.roAttached) params.ro_attached = f.roAttached;
  return params;
};

const SearchInput = ({ value, onChange }) => {
  const length = String(value || "").trim().length;
  const tooShort = length > 0 && length < MIN_SEARCH_LENGTH;
  return (
    <>
      <Input
        prefix={<Icon icon="cil:search" width={16} color="#4b5563" />}
        placeholder={`Search (min ${MIN_SEARCH_LENGTH} characters)...`}
        allowClear
        value={value}
        status={tooShort ? "warning" : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {tooShort && (
        <span style={{ fontSize: 11, color: "#d97706", marginTop: 2 }}>
          Enter at least {MIN_SEARCH_LENGTH} characters
        </span>
      )}
    </>
  );
};

const ExportReport = () => {
  const user = useSelector((state) => state.auth.user);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  const [jobType, setJobType] = useState("");
  const [exportNumber, setExportNumber] = useState("");
  const [createdAtFrom, setCreatedAtFrom] = useState(null);
  const [createdAtTo, setCreatedAtTo] = useState(null);
  const [createdBy, setCreatedBy] = useState("");
  const [carrier, setCarrier] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [afsysJobNo, setAfsysJobNo] = useState("");
  const [bookingRef, setBookingRef] = useState("");
  const [salesHod, setSalesHod] = useState("");
  const [csHod, setCsHod] = useState("");
  const [salesHodApproved, setSalesHodApproved] = useState("");
  const [csHodApproved, setCsHodApproved] = useState("");
  const [pol, setPol] = useState("");
  const [fpod, setFpod] = useState("");
  const [pendingWith, setPendingWith] = useState("all");
  const [status, setStatus] = useState("");
  const [bookingVessel, setBookingVessel] = useState("");
  const [bookingVoyage, setBookingVoyage] = useState("");
  const [vslVoy, setVslVoy] = useState("");
  const [loadList, setLoadList] = useState("");
  const [transportation, setTransportation] = useState("");
  const [cnfInvolved, setCnfInvolved] = useState("");
  const [equipmentType, setEquipmentType] = useState("");
  const [roAttached, setRoAttached] = useState("");
  const [roRemarks, setRoRemarks] = useState("");

  const currentFilters = {
    jobType, exportNumber, createdAtFrom, createdAtTo,
    createdBy, carrier, customerName, afsysJobNo,
    bookingRef, salesHod, csHod, salesHodApproved, csHodApproved, pol, fpod, pendingWith,
    status, bookingVessel, bookingVoyage, vslVoy, loadList, transportation, cnfInvolved, equipmentType,
    roAttached, roRemarks,
  };

  const debounceRef = useRef(null);
  const { exporting, startExport } = useReportExport();

  const handleExport = () => {
    startExport(buildFilterParams(currentFilters));
  };

  const buildUrl = useCallback((page, size, f = {}) => {
    let url = `/liner/sales-input/reports/?page=${page}&page_size=${size}`;
    Object.entries(buildFilterParams(f)).forEach(([key, value]) => {
      url += `&${key}=${encodeURIComponent(value)}`;
    });
    return url;
  }, []);

  const fetchData = useCallback(async (page, size, filters) => {
    setLoading(true);
    try {
      const url = buildUrl(page, size, filters);
      const response = await apiClient.get(url);
      if (response.data.status === "success") {
        const resultData = response.data.data.results || response.data.data || [];
        setData(resultData.map((r) => ({ ...r, key: r.id })));
        setTotal(response.data.data.count || resultData.length);
        setCurrentPage(response.data.data.current_page || page);
        setPageSize(response.data.data.page_size || size);
      }
    } catch {
      message.error("Failed to fetch export reports");
    } finally {
      setLoading(false);
    }
  }, [buildUrl]);

  // Auto-fetch with debounce whenever the filters actually sent change - typing the
  // 1st / 2nd character of a search sends nothing new, so it does not refetch.
  const filterKey = JSON.stringify(buildFilterParams(currentFilters));
  useEffect(() => {
    const filters = currentFilters;

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchData(1, pageSize, filters);
      setCurrentPage(1);
    }, 500);

    return () => clearTimeout(debounceRef.current);
  }, [filterKey]);

  // Pagination change — fetch immediately with current filters
  const handleTableChange = (pagination) => {
    const { current, pageSize: ps } = pagination;
    setCurrentPage(current);
    setPageSize(ps);
    fetchData(current, ps, currentFilters);
  };

  const handleClear = () => {
    setJobType("");
    setExportNumber("");
    setCreatedAtFrom(null);
    setCreatedAtTo(null);
    setCreatedBy("");
    setCarrier("");
    setCustomerName("");
    setAfsysJobNo("");
    setBookingRef("");
    setSalesHod("");
    setCsHod("");
    setSalesHodApproved("");
    setCsHodApproved("");
    setPol("");
    setFpod("");
    setPendingWith("all");
    setStatus("");
    setBookingVessel("");
    setBookingVoyage("");
    setVslVoy("");
    setLoadList("");
    setTransportation("");
    setCnfInvolved("");
    setEquipmentType("");
    setRoAttached("");
    setRoRemarks("");
  };

  const labelCls = "block text-xs font-semibold text-gray-600 mb-1";
  const colCls = "flex flex-col";

  return (
    <div className="px-4 py-4" style={{ maxWidth: "100%" }}>
      <div className="bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden">
        <div className="p-6 space-y-4">

          {/* Always-visible default filters + toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">

            {/* Default filter 1 — Pending With */}
            <div className={colCls}>
              <label className={labelCls}>Pending With</label>
              <Select value={pendingWith} onChange={setPendingWith} style={{ width: "100%" }}>
                <Option value="all">All</Option>
                <Option value="SALES HOD">Sales HOD</Option>
                <Option value="CS">CS Team</Option>
                <Option value="CNF">CNF Team</Option>
                <Option value="CS HOD">CS HOD</Option>
                <Option value="ACCOUNTS">Accounts</Option>
                <Option value="WORKFLOW COMPLETED">Workflow Completed</Option>
              </Select>
            </div>

            {/* Default filter 2 — Customer Name */}
            <div className={colCls}>
              <label className={labelCls}>Customer Name</label>
              <SearchInput value={customerName} onChange={setCustomerName} />
            </div>

            <div className={colCls}>
              <label className={labelCls}>Carrier</label>
              <SearchInput value={carrier} onChange={setCarrier} />
            </div>


            <div className={colCls}>
              <label className={labelCls}>Export No (DMS)</label>
              <SearchInput value={exportNumber} onChange={setExportNumber} />
            </div>


            <div className={colCls}>
              <label className={labelCls}>Sales HOD (Full Name / Email)</label>
              <Input
                placeholder="Exact full name or email"
                allowClear
                value={salesHod}
                onChange={(e) => setSalesHod(e.target.value)}
              />
            </div>

            <div className={colCls}>
              <label className={labelCls}>CS HOD (Full Name / Email)</label>
              <Input
                placeholder="Exact full name or email"
                allowClear
                value={csHod}
                onChange={(e) => setCsHod(e.target.value)}
              />
            </div>


            <div className={colCls}>
              <label className={labelCls}>POL</label>
              <SearchInput value={pol} onChange={setPol} />
            </div>


            <div className={colCls}>
              <label className={labelCls}>FPOD</label>
              <SearchInput value={fpod} onChange={setFpod} />
            </div>

            {/* More filters toggle */}
            <div className={colCls} style={{ flexShrink: 0 }}>
              <label className={labelCls} style={{ visibility: "hidden" }}>.</label>
              <div style={{ display: "flex", gap: 8 }}>
                <Button
                  type={filtersExpanded ? "primary" : "default"}
                  onClick={() => setFiltersExpanded((p) => !p)}
                  icon={<Icon icon={filtersExpanded ? "mdi:tune-vertical" : "mdi:tune"} width="16" height="16" />}
                >
                  {(() => {

                    const extra = [jobType, exportNumber, createdAtFrom, createdAtTo,
                      createdBy, carrier, customerName, afsysJobNo, bookingRef,
                      salesHod, csHod, salesHodApproved, csHodApproved, pol, fpod, status,
                      bookingVessel, bookingVoyage, vslVoy,
                      loadList, transportation, cnfInvolved, equipmentType, roAttached, roRemarks,
                      pendingWith !== "all" ? pendingWith : ""].filter(Boolean).length;
                    return extra > 0 ? (
                      <span style={{
                        marginLeft: 4, background: "#1b9cac", color: "#fff",
                        borderRadius: 10, padding: "0px 6px", fontSize: 11, fontWeight: 700,
                      }}>{extra}</span>
                    ) : null;
                  })()}
                </Button>

                <Button
                  type="primary"
                  onClick={handleExport}
                  loading={exporting}
                  icon={<Icon icon="lucide:download" width="16" height="16" />}
                  style={{ borderRadius: 8, fontWeight: 500 }}
                >
                  Export
                </Button>

                {(jobType || exportNumber || createdAtFrom || createdAtTo || createdBy || carrier ||
                  customerName || afsysJobNo || bookingRef || salesHod || csHod || salesHodApproved ||
                  csHodApproved || pol || fpod || pendingWith !== "all" ||
                  status || bookingVessel || bookingVoyage || vslVoy || loadList || transportation || cnfInvolved ||
                  equipmentType ||
                  roAttached || roRemarks) && (
                    <Button onClick={handleClear} icon={<Icon icon="pajamas:clear" width={14} />}>
                      Clear
                    </Button>
                  )}
              </div>
            </div>

          </div>

          {/* Collapsible extra filters */}
          {filtersExpanded && (
            <div style={{
              padding: "10px", background: "#fafafa", borderRadius: "8px",
              border: "1px solid #f0f0f0", width: "100%",
            }}>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">

                <div className={colCls}>
                  <label className={labelCls}>Job Type</label>
                  <Select value={jobType || undefined} onChange={setJobType} placeholder="All" allowClear style={{ width: "100%" }}>
                    <Option value="LINER">LINER</Option>

                    <Option value="FORWARDING">FORWARDING</Option>
                    <Option value="CROSS TRADE">CROSS-TRADE</Option>
                    <Option value="OTHERS">OTHERS</Option>
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Created By (Email)</label>
                  <Input
                    type="email"
                    placeholder="Enter creator's email"
                    allowClear
                    value={createdBy}
                    onChange={(e) => setCreatedBy(e.target.value)}
                  />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>AFSYS Job No.</label>
                  <SearchInput value={afsysJobNo} onChange={setAfsysJobNo} />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Booking Ref</label>
                  <SearchInput value={bookingRef} onChange={setBookingRef} />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Created Date (From)</label>
                  <DatePicker value={createdAtFrom} onChange={setCreatedAtFrom} format="DD-MM-YYYY" placeholder="From date" style={{ width: "100%" }} />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Created Date (To)</label>
                  <DatePicker value={createdAtTo} onChange={setCreatedAtTo} format="DD-MM-YYYY" placeholder="To date" style={{ width: "100%" }} />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Status</label>
                  <Select value={status || undefined} onChange={(v) => setStatus(v || "")} placeholder="All" allowClear style={{ width: "100%" }}>
                    {STATUS_OPTIONS.map(([value, label]) => (
                      <Option key={value} value={value}>{label}</Option>
                    ))}
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Sales HOD Approved</label>
                  <Select value={salesHodApproved || undefined} onChange={(v) => setSalesHodApproved(v || "")} placeholder="All" allowClear style={{ width: "100%" }}>
                    <Option value="true">Yes</Option>
                    <Option value="false">No</Option>
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>CS HOD Approved</label>
                  <Select value={csHodApproved || undefined} onChange={(v) => setCsHodApproved(v || "")} placeholder="All" allowClear style={{ width: "100%" }}>
                    <Option value="true">Yes</Option>
                    <Option value="false">No</Option>
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Booking Vessel</label>
                  <SearchInput value={bookingVessel} onChange={setBookingVessel} />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Booking Voyage</label>
                  <SearchInput value={bookingVoyage} onChange={setBookingVoyage} />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>VSL/VOY</label>
                  <SearchInput value={vslVoy} onChange={setVslVoy} />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Load List (Y/N)</label>
                  <Select value={loadList || undefined} onChange={(v) => setLoadList(v || "")} placeholder="All" allowClear style={{ width: "100%" }}>
                    <Option value="true">Yes</Option>
                    <Option value="false">No</Option>
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Transportation (Y/N)</label>
                  <Select value={transportation || undefined} onChange={(v) => setTransportation(v || "")} placeholder="All" allowClear style={{ width: "100%" }}>
                    <Option value="true">Yes</Option>
                    <Option value="false">No</Option>
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>CNF Involved (Y/N)</label>
                  <Select value={cnfInvolved || undefined} onChange={(v) => setCnfInvolved(v || "")} placeholder="All" allowClear style={{ width: "100%" }}>
                    <Option value="true">Yes</Option>
                    <Option value="false">No</Option>
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>Equipment Type</label>
                  <EquipmentTypeSelect
                    value={equipmentType || undefined}
                    onChange={(v) => setEquipmentType(v || "")}
                    placeholder="All"
                    allowClear
                    style={{ width: "100%" }}
                  />
                </div>

                <div className={colCls}>
                  <label className={labelCls}>RO Attached (Y/N)</label>
                  <Select value={roAttached || undefined} onChange={(v) => setRoAttached(v || "")} placeholder="All" allowClear style={{ width: "100%" }}>
                    <Option value="true">Yes</Option>
                    <Option value="false">No</Option>
                  </Select>
                </div>

                <div className={colCls}>
                  <label className={labelCls}>RO Remarks</label>
                  <SearchInput value={roRemarks} onChange={setRoRemarks} />
                </div>

              </div>
            </div>
          )}

          {/* Table */}
          <section>
            <CommonTable
              columns={[
                { title: "Export No", dataIndex: "export_number", key: "export_number", render: (v) => <span style={{ fontWeight: 600, color: "#0d9488" }}>{v || "N/A (Draft)"}</span> },
                { title: "Job Type", dataIndex: "job_type", key: "job_type", render: (v) => v ? <Tag color="geekblue">{v}</Tag> : "-" },
                { title: "Created Date", dataIndex: "export_created_date", key: "export_created_date", render: (d) => d ? dayjs(d).format("DD-MM-YYYY") : "-" },
                { title: "Created By", dataIndex: "created_by_name", key: "created_by_name", render: (v) => v || "-" },
                { title: "Carrier", dataIndex: "carrier_name", key: "carrier_name", render: (v) => v || "-" },
                { title: "Customer", dataIndex: "customer_name", key: "customer_name", render: (v) => v || "-" },
                { title: "POL", dataIndex: "port_of_loading", key: "port_of_loading", render: (v) => v || "-" },
                { title: "FPOD", dataIndex: "final_pod", key: "final_pod", render: (v) => v || "-" },
                { title: "Vessel / Voyage", dataIndex: "vessel_voyage", key: "vessel_voyage", render: (v, r) => v || r.vessel_voyage_remarks || "-" },
                { title: "Booking Vessel", dataIndex: "booking_vessel", key: "booking_vessel", render: (v) => v || "-" },
                { title: "Booking Voyage", dataIndex: "booking_voyage", key: "booking_voyage", render: (v) => v || "-" },
                { title: "Job No (AFSYS)", dataIndex: "afsys_job_no", key: "afsys_job_no", render: (v) => <span style={{ fontFamily: "monospace" }}>{v || "-"}</span> },
                { title: "Booking Ref", dataIndex: "booking_ref_no", key: "booking_ref_no", render: (v) => <span style={{ fontFamily: "monospace" }}>{v || "-"}</span> },
                { title: "Sales HOD", dataIndex: "sales_hod", key: "sales_hod", render: (v) => v || "-" },
                {
                  title: "Sales HOD Approved", dataIndex: "sales_hod_approved", key: "sales_hod_approved",
                  render: (v) => <Tag color={v ? "green" : "default"}>{v ? "Yes" : "No"}</Tag>,
                },
                { title: "CS HOD", dataIndex: "cs_hod_name", key: "cs_hod_name", render: (v) => v || "-" },
                {
                  title: "CS HOD Approved", dataIndex: "cs_hod_approved", key: "cs_hod_approved",
                  render: (v) => <Tag color={v ? "green" : "default"}>{v ? "Yes" : "No"}</Tag>,
                },
                { title: "Pending With", dataIndex: "pending_with", key: "pending_with", render: (v) => <Tag color="blue">{v || "-"}</Tag> },
                {
                  title: "Status", dataIndex: "status", key: "status",
                  render: (v) => (v ? <Tag color={statusColor(v)}>{statusLabel(v)}</Tag> : "-"),
                },
                {
                  title: "Load List (Y/N)", dataIndex: "is_load_list_uploaded", key: "is_load_list_uploaded",
                  render: (v) => <Tag color={v ? "green" : "default"}>{v ? "Y" : "N"}</Tag>,
                },
                {
                  title: "Transportation (Y/N)", dataIndex: "transportation", key: "transportation",
                  render: (v) => <Tag color={v ? "green" : "default"}>{v ? "Y" : "N"}</Tag>,
                },
                {
                  title: "CNF Involved (Y/N)", dataIndex: "cnf_involved", key: "cnf_involved",
                  render: (v) => <Tag color={v ? "green" : "default"}>{v ? "Y" : "N"}</Tag>,
                },
                { title: "Equipment Type", dataIndex: "equipment_type", key: "equipment_type", render: (v) => v || "-" },
                {
                  title: "RO Attached (Y/N)", dataIndex: "is_ro_attached", key: "is_ro_attached",
                  render: (v) => v ? <Tag color={v === "Yes" ? "green" : "default"}>{v === "Yes" ? "Y" : "N"}</Tag> : "-",
                },
                {
                  title: "RO Remarks", dataIndex: "ro_remarks", key: "ro_remarks", width: 260,
                  // The table sizes columns to their content, so the box gets a fixed width. Long remarks
                  // show 2 lines; the full text is in a tooltip, which opens only when the text is cut off.
                  render: (v) => (v
                    ? <ClampedText rows={2} style={{ width: 240 }}>{v}</ClampedText>
                    : "-"),
                },
              ]}
              data={data}
              loading={loading}
              yescomp
              page={currentPage}
              total={total}
              pagesize={pageSize}
              onTableChange={handleTableChange}
              onRow={(record) => ({
                onClick: () => {
                  let url = "";
                  if (record.status === "draft") {
                    url = `${window.location.origin}/sales-input?id=${record.id}`;
                  } else {
                    const path = resolveApprovalRoute(record, user);
                    url = path ? `${window.location.origin}${path}` : `${window.location.origin}/approval?id=${record.id}`;
                  }
                  window.open(url, "_blank", "noopener,noreferrer");
                },
                style: { cursor: "pointer" },
              })}
            />
          </section>
        </div>
      </div>
    </div>
  );
};

export default ExportReport;
