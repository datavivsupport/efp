import dayjs from "../../dayjs-config";

/*
 * Role-wise DMS dashboard logic, ported from the client prototype (EFP_DMS_Dashboard 1.html).
 * Everything here is pure: jobs + UI state in, view data out. The jobs come from
 * dashboardApi.js, already scoped by the backend to the selected view and user, so no
 * view here filters jobs by "who I am" - that is the server's job.
 */

/** Rows per page in the job list until the user picks another size. */
export const PAGE_SIZE = 10;

export const PERIOD_OPTIONS = [
  { value: "7", label: "Last 7 Days" },
  { value: "30", label: "Last 1 Month" },
  { value: "90", label: "Last 3 Months" },
  { value: "ALL", label: "All" },
];

export const JOB_TYPE_OPTIONS = [
  { value: "ALL", label: "All Job Types" },
  { value: "FORWARDING", label: "Forwarding" },
  { value: "LINER", label: "Liner" },
  { value: "CROSS TRADE", label: "Cross Trade" },
  { value: "OTHERS", label: "Others" },
];

/*
 * API data is checked on the way in (normalizeViews / normalizeJobs / normalizeExecutives):
 * a missing list is an empty list, a malformed row is dropped, a bad date counts as today,
 * so odd data shows as less data - never as a crashed page.
 */
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const asList = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (v === null || v === undefined ? "" : String(v));
const hasId = (v) => v !== null && v !== undefined && v !== "";

/** The API's as_of day, or today when it is missing or not a date. */
const refDay = (asOf) => {
  const d = dayjs(asOf ?? undefined);
  return (d.isValid() ? d : dayjs()).startOf("day");
};

/** The views this page can draw. */
export const VIEW_KEYS = ["sales_exec", "sales_hod", "cs", "cnf", "cs_hod", "accounts"];

/**
 * API views payload -> { default, views: [{ value, label }] }, keeping only views this page
 * knows how to draw (a view added on the server first is left out, not drawn wrongly).
 */
export const normalizeViews = (data) => {
  const seen = new Set();
  const views = [];
  asList(data?.views).forEach((v) => {
    if (!isObj(v) || !VIEW_KEYS.includes(v.value) || seen.has(v.value)) return;
    seen.add(v.value);
    views.push({ value: v.value, label: text(v.label) || roleConfig(v.value).name });
  });
  const fallback = views[0]?.value || "";
  return { views, default: views.some((v) => v.value === data?.default) ? data.default : fallback };
};

/** API `executives` -> [{ id, name }], rows without an id dropped. */
export const normalizeExecutives = (list) =>
  asList(list)
    .filter((e) => isObj(e) && hasId(e.id))
    .map((e) => ({ id: e.id, name: text(e.name) || `User ${e.id}` }));

/** Sales HOD's executive filter, from normalizeExecutives' list. */
export const executiveOptions = (executives = []) => [
  { value: "ALL", label: "All Sales Executives" },
  ...asList(executives).map((e) => ({ value: String(e.id), label: e.name })),
];

export const DEFAULT_PERIOD = "ALL";

export const INITIAL_STATE = {
  role: "",
  card: "",
  q: "",
  type: "ALL",
  period: DEFAULT_PERIOD,
  exec: "ALL",
  page: 0,
  pageSize: PAGE_SIZE,
  sub: "",
  pT: DEFAULT_PERIOD,
  pS: DEFAULT_PERIOD,
  pC: DEFAULT_PERIOD,
  modal: "",
  statusPick: "",
  tab: "list",
};

/** Card accent colour and tint. */
const CARD_TONES = {
  blue: ["#3b82f6", "#e0edff"],
  orange: ["#f79009", "#fef0c7"],
  green: ["#12b76a", "#d1fadf"],
  red: ["#f04438", "#fee4e2"],
  teal: ["#17a2b8", "#d5f1f6"],
  grey: ["#98a2b3", "#eef1f4"],
  purple: ["#7a5af8", "#ebe9fe"],
};

/** Worked-out status tone -> antd Tag colour; used only when the API sends no raw status. */
const STATUS_TAGS = { pending: "warning", ok: "success", bad: "error", info: "processing", mute: "default" };

/** The raw job status as the Approval dashboard's table shows it: [Tag colour, label]. */
const approvalStatus = (status) => {
  const color =
    status === "approved" ? "success" : status === "submitted" ? "warning" : status === "draft" ? "default" : "error";
  return [color, status === "submitted" ? "PENDING" : status.toUpperCase()];
};

export const CHART_COLORS = { created: "#6366f1", completed: "#10b981", rejected: "#ef4444", carrier: "#17a2b8" };

/*
 * Stage codes
 * DR draft · SR rejected by Sales HOD (closed) · SP pending Sales HOD · RT returned to Sales Exec
 * LL CNF load list · CB CS booking details (Sales HOD approved, CNF done, CS still to update)
 * CD CS documents · HR rejected by CS HOD · HP pending CS HOD
 * AR rejected by Accounts · AP pending Accounts · PD pending documents · DN completed
 */
const STAGE_RANK = { DR: -1, SR: 0, SP: 1, RT: 1, LL: 2, CB: 2, CD: 3, HR: 3.5, HP: 4, AR: 4.5, AP: 5, PD: 6, DN: 7 };
const APPROVED_STAGES = ["LL", "CB", "CD", "HR", "HP", "AR", "AP", "PD", "DN"];

const rank = (j) => STAGE_RANK[j.stage];
const isLive = (j) => j.stage !== "DR";
const isStage = (st) => (j) => j.stage === st;
const inStages = (list) => (j) => list.includes(j.stage);
const card = (id, label, hint, tone, pred, subs = []) => ({ id, label, hint, tone, pred, subs });

const periodDays = (value) => (value === "ALL" ? 9999 : Number(value));

/**
 * The fields resolveApprovalRoute (Components/Approval) reads, under the names it reads them,
 * so the View button opens the same screen the job's other links open.
 */
const routeFields = (r) => ({
  id: r.id,
  job_type: r.job_type,
  status: r.status,
  current_stage: r.current_stage,
  is_hod_approved: r.is_hod_approved,
  sales_hod: r.sales_hod_name,
  cs_hod: r.cs_hod_id,
  created_by_user: r.sales_executive_id,
  created_by_name: r.sales_executive_name,
});

/**
 * API record -> the shape the dashboard logic works on (dates as "days before asOf").
 * Rows that are not objects or have no id are dropped; missing text shows as "—".
 */
export const normalizeJobs = (records, asOf) => {
  const ref = refDay(asOf);
  const daysAgo = (value) => {
    if (!value) return 0;
    const d = dayjs(value);
    return d.isValid() ? ref.diff(d.startOf("day"), "day") : 0;
  };
  const age = (value) => (Number.isFinite(Number(value)) && value !== null ? Number(value) : 0);
  return asList(records)
    .filter((r) => isObj(r) && hasId(r.id))
    .map((r) => ({
      id: r.id,
      no: text(r.export_no) || "—",
      customer: text(r.customer_name) || "—",
      type: text(r.job_type),
      carrier: text(r.carrier_name) || "—",
      stage: text(r.stage),
      d: daysAgo(r.created_date),
      closed: daysAgo(r.closed_date),
      savedD: daysAgo(r.last_saved_date),
      exec: r.sales_executive_id,
      execName: text(r.sales_executive_name),
      route: routeFields(r),
      tr: Boolean(r.transportation),
      csUpd: Boolean(r.cs_updated),
      reapp: Boolean(r.reapproval),
      by: text(r.rejected_by),
      age: age(r.pending_days),
      csDocs: Boolean(r.cs_docs_pending),
      cnfDocs: Boolean(r.cnf_docs_pending),
      saved: Boolean(r.saved),
      pol: text(r.pol),
      fpod: text(r.fpod),
      cont: text(r.containers),
      // As the API sends them, for the job table's Approval-dashboard columns (see jobRow).
      rawStatus: text(r.status),
      apiPendingWith: text(r.pending_with),
      afsys: text(r.afsys_job_no),
      bookingRef: text(r.booking_ref_no),
      carrier2: text(r.carrier_name_2),
    }));
};

/** Cards, scope and labels for one dashboard view. */
export const roleConfig = (role) => {
  const done = card("done", "Completed", "Workflow completed", "teal", isStage("DN"));

  if (role === "sales_exec")
    return {
      name: "Sales Executive",
      scopeLabel: "Showing only the bookings you created",
      listTitle: "My Bookings",
      cards: [
        card("total", "Total Bookings", "Submitted by you", "blue", isLive),
        card("pend", "Pending HOD Approval", "Waiting for Sales HOD", "orange", isStage("SP")),
        card("appr", "Approved", "Approved by Sales HOD", "green", (j) => rank(j) >= 2),
        card("rej", "Rejected", "Raise a new job", "red", isStage("SR")),
        card("ret", "Returned to Me", "Needs your action", "purple", isStage("RT")),
        done,
        card("draft", "In Draft", "Saved, not submitted", "grey", isStage("DR")),
      ],
    };

  if (role === "sales_hod")
    return {
      name: "Sales HOD",
      scopeLabel: "Showing bookings routed to you for approval",
      listTitle: "Approvals",
      cards: [
        card("total", "Total Requests", "All bookings routed to you", "blue", isLive),
        card("pend", "Pending With Me", "Waiting for your approval", "orange", isStage("SP")),
        card("appr", "Approved By Me", "Released to CNF / CS", "green", (j) => rank(j) >= 2),
        card("rej", "Rejected By Me", "Closed, new job needed", "red", isStage("SR")),
        card("ret", "Returned to Sales Executive", "Rejected by CS / CNF, approval blocked", "purple", isStage("RT")),
        done,
        card("draft", "In Draft", "Saved by your team, not submitted", "grey", isStage("DR")),
      ],
    };

  if (role === "cs") {
    const upd = (j) => (j.stage === "SP" || j.stage === "LL" || j.stage === "CB") && !j.csUpd;
    const docs = isStage("CD");
    const ret = (j) => j.stage === "HR" || j.stage === "AR";
    const all = (j) => upd(j) || docs(j) || ret(j);
    return {
      name: "CS Team",
      scopeLabel: "Team view: all jobs handled by the CS Team",
      listTitle: "CS Team Jobs",
      cards: [
        card("total", "Total Requests", "All jobs received by CS", "blue", isLive),
        card("all", "Pending With CS Team", "Hover for breakdown", "orange", all, [
          { id: "s1", label: "Booking update (Stage 1)", pred: upd },
          { id: "s2", label: "LPO / Invoice upload (Stage 2)", pred: docs },
          { id: "s3", label: "Returned for correction (CS HOD / Accounts)", pred: ret },
        ]),
        card("hod", "Awaiting CS HOD", "Sent for approval", "purple", isStage("HP")),
        card("rej", "Rejected By CS", "Returned to Sales Executive", "red", (j) => j.stage === "RT" && j.by === "CS"),
        card("pd", "Pending Documents", "Outstanding CS documents", "orange", (j) => j.stage === "PD" && j.csDocs),
        done,
        card("draft", "In Draft", "Saved by CS, not confirmed", "grey", (j) => j.saved && (upd(j) || docs(j))),
      ],
    };
  }

  if (role === "cnf")
    return {
      name: "CNF Team",
      scopeLabel: "Team view: jobs the CNF Team is part of",
      listTitle: "CNF Team Jobs",
      cards: [
        card("total", "Total Requests", "All Transportation jobs", "blue", isLive),
        card("all", "Pending With CNF Team", "Load List to upload", "orange", isStage("LL")),
        card("up", "Upcoming", "Awaiting Sales HOD approval", "purple", isStage("SP")),
        card("rej", "Rejected By CNF", "Returned to Sales Executive", "red", (j) => j.stage === "RT" && j.by === "CNF"),
        card("pd", "Pending Documents", "Outstanding CNF documents", "orange", (j) => j.stage === "PD" && j.cnfDocs),
        done,
        card("draft", "In Draft", "Saved by CNF, Load List not uploaded", "grey", (j) => j.saved && j.stage === "LL"),
      ],
    };

  if (role === "cs_hod")
    return {
      name: "CS HOD",
      scopeLabel: "Showing jobs where you are the selected CS HOD",
      listTitle: "My Approvals",
      cards: [
        card("total", "Total Requests", "All jobs routed to you", "blue", isLive),
        card("pend", "Pending With Me", "Waiting for your approval", "orange", isStage("HP")),
        card("appr", "Approved By Me", "Sent to Accounts", "green", (j) => rank(j) >= 5),
        card("rej", "Rejected By Me", "Returned to CS Team", "red", isStage("HR")),
        done,
        card("draft", "In Draft", "Remarks saved, not approved", "grey", (j) => j.saved && j.stage === "HP"),
      ],
    };

  return {
    name: "Accounts",
    scopeLabel: "Team view: all jobs that have reached Accounts",
    listTitle: "Accounts Jobs",
    cards: [
      card("total", "Total Requests", "All jobs sent to Accounts", "blue", isLive),
      card("pend", "Pending With Accounts", "Record payment and approve", "orange", isStage("AP")),
      card("appr", "Approved By Accounts", "Payment details recorded", "green", (j) => rank(j) >= 6),
      card("rej", "Rejected By Accounts", "Returned to CS Team", "red", isStage("AR")),
      done,
      card("draft", "In Draft", "Saved with Save Update, not approved", "grey", (j) => j.saved && j.stage === "AP"),
    ],
  };
};

/** Status Distribution groups per view: [label, colour, predicate]. */
const statusGroups = (role) => {
  const OR = "#f79009", GR = "#12b76a", RD = "#f04438", PU = "#7a5af8", BL = "#3b82f6";
  if (role === "sales_exec")
    return [
      ["Pending HOD Approval", OR, inStages(["SP"])],
      ["Approved, in process", BL, inStages(["LL", "CB", "CD", "HR", "HP", "AR", "AP", "PD"])],
      ["Returned to Me", PU, inStages(["RT"])],
      ["Rejected", RD, inStages(["SR"])],
      ["Completed", GR, inStages(["DN"])],
    ];
  if (role === "cs_hod")
    return [
      ["Pending With Me", OR, inStages(["HP"])],
      ["Rejected By Me", RD, inStages(["HR"])],
      ["With Accounts", BL, inStages(["AP"])],
      ["Rejected By Accounts", PU, inStages(["AR"])],
      ["Pending Documents", OR, inStages(["PD"])],
      ["Completed", GR, inStages(["DN"])],
    ];
  if (role === "accounts")
    return [
      ["Pending With Accounts", OR, inStages(["AP"])],
      ["Rejected By Accounts", RD, inStages(["AR"])],
      ["Pending Documents", BL, inStages(["PD"])],
      ["Completed", GR, inStages(["DN"])],
    ];
  return [
    ["Sales HOD Approval", OR, inStages(["SP"])],
    ["Returned to Sales Exec", PU, inStages(["RT"])],
    ["Load List (CNF)", BL, inStages(["LL"])],
    ["Documents (CS)", BL, inStages(["CB", "CD", "HR", "AR"])],
    ["CS HOD Approval", OR, inStages(["HP"])],
    ["Accounts", BL, inStages(["AP"])],
    ["Pending Documents", OR, inStages(["PD"])],
    ["Completed", GR, inStages(["DN"])],
    ["Rejected by Sales HOD", RD, inStages(["SR"])],
  ];
};

const dateHelpers = (asOf) => {
  const ref = refDay(asOf);
  const day = (d) => ref.subtract(d, "day");
  return { day, fmt: (d) => day(d).format("DD-MM-YYYY") };
};

/** One table row, as the Approval dashboard's table maps it (see the comment below). */
const jobRow = (j, role, fmt) => {
  // Status worked out per view - only used when the API sends no raw status.
  let status = "In Progress";
  let tone = "info";
  const st = j.stage;
  if (st === "DR") {
    status = "Draft";
    tone = "mute";
  } else if (st === "SP" || st === "HP" || st === "AP") {
    status = "Pending";
    tone = "pending";
  } else if (st === "RT") {
    status = `Rejected by ${j.by || "CS / CNF"} Team`;
    tone = "bad";
  } else if (st === "SR") {
    status = j.by === "SALES" ? "Closed by Sales Executive" : "Rejected by Sales HOD";
    tone = "bad";
  } else if (st === "HR") {
    status = "Rejected by CS HOD";
    tone = "bad";
  } else if (st === "AR") {
    status = "Rejected by Accounts";
    tone = "bad";
  } else if (st === "PD") {
    status = "Pending Docs";
    tone = "pending";
  } else if (st === "DN") {
    status = "Workflow Completed";
    tone = "ok";
  }
  if (role === "sales_exec" && !["SP", "RT", "DR", "SR", "DN"].includes(st)) {
    status = "Approved";
    tone = "ok";
  }
  const final = st === "DN" || st === "SR" || st === "DR";
  // The job table maps its columns as the Approval dashboard's does: the API's raw status
  // (the status worked out above is only a fallback if it is missing) and the API's Pending
  // With text as it is - get_pending_with, the same value the Reports table shows.
  const [statusColor, statusLabel] = j.rawStatus
    ? approvalStatus(j.rawStatus)
    : [STATUS_TAGS[tone], status.toUpperCase()];
  return {
    id: j.id,
    no: st === "DR" ? "N/A (Draft)" : j.no,
    isDraft: st === "DR",
    // normalizeJobs shows a missing name as "—"; the table shows "-", as the Approval one does.
    customer: j.customer === "—" ? "" : j.customer,
    type: j.type,
    carrier: j.carrier === "—" ? "" : j.carrier,
    afsys: j.afsys,
    bookingRef: j.bookingRef,
    carrier2: j.carrier2,
    execName: j.execName,
    date: fmt(j.d),
    pendingWith: j.apiPendingWith,
    status: statusLabel,
    statusColor,
    since: final ? "—" : `${j.age} ${j.age === 1 ? "day" : "days"}`,
    route: j.route,
  };
};

const sum = (a) => a.reduce((x, y) => x + y, 0);

/** A trend bucket's x-axis label, as on the Approval dashboard: "Nov 05", "Nov 05–11", "Nov 29 – Dec 05". */
const bucketLabel = (from, to) => {
  if (from.isSame(to, "day")) return from.format("MMM DD");
  if (from.isSame(to, "month")) return `${from.format("MMM DD")}–${to.format("DD")}`;
  return `${from.format("MMM DD")} – ${to.format("MMM DD")}`;
};

/** A trend bucket's dates for the detailed table: "05 Nov 2026", "05 Nov – 11 Nov 2026". */
const bucketRange = (from, to) => {
  if (from.isSame(to, "day")) return to.format("DD MMM YYYY");
  if (from.isSame(to, "year")) return `${from.format("DD MMM")} – ${to.format("DD MMM YYYY")}`;
  return `${from.format("DD MMM YYYY")} – ${to.format("DD MMM YYYY")}`;
};

/** The trend's chart and table data from its buckets ([from, to] days, oldest first) and counts. */
const trendResult = (unit, buckets, labels, created, completed, rejected) => ({
  unit,
  range: buckets.length
    ? `${buckets[0][0].format("DD MMM YYYY")} – ${buckets[buckets.length - 1][1].format("DD MMM YYYY")}`
    : "",
  nCreated: sum(created),
  nCompleted: sum(completed),
  nRejected: sum(rejected),
  labels,
  series: { created, completed, rejected },
  // The detailed view's table: one row per bucket, oldest first.
  rows: buckets.map(([from, to], i) => ({
    label: labels[i],
    range: bucketRange(from, to),
    created: created[i],
    completed: completed[i],
    rejected: rejected[i],
  })),
});

/** Counts each job into created / completed / rejected by bucket; bucketOf(daysAgo) -> index or -1. */
const countTrend = (chartJobs, n, bucketOf) => {
  const created = new Array(n).fill(0);
  const completed = new Array(n).fill(0);
  const rejected = new Array(n).fill(0);
  const put = (arr, d) => {
    const i = bucketOf(d);
    if (i >= 0 && i < n) arr[i]++;
  };
  chartJobs.forEach((j) => {
    put(created, j.d);
    if (j.stage === "DN") put(completed, j.closed);
    if (j.stage === "SR" || j.stage === "RT") put(rejected, j.closed);
  });
  return { created, completed, rejected };
};

/**
 * "All": the whole history, one bucket per month - from the month of the oldest job to the
 * current one (which runs up to asOf).
 */
const monthlyTrend = (chartJobs, { day }) => {
  const ref = day(0);
  const thisMonth = ref.startOf("month");
  const oldestDays = chartJobs.reduce((m, j) => Math.max(m, j.d), 0);
  const n = thisMonth.diff(day(oldestDays).startOf("month"), "month") + 1;
  const first = thisMonth.subtract(n - 1, "month");
  const { created, completed, rejected } = countTrend(chartJobs, n, (d) =>
    d < 0 ? -1 : day(d).startOf("month").diff(first, "month"),
  );
  const buckets = Array.from({ length: n }, (_, i) => {
    const from = first.add(i, "month");
    const end = from.endOf("month").startOf("day");
    return [from, end.isAfter(ref) ? ref : end];
  });
  const labels = buckets.map(([from]) => from.format("MMM YYYY"));
  return trendResult("Monthly", buckets, labels, created, completed, rejected);
};

/**
 * Created / completed / rejected per day (7 days, 1 month), per week (3 months) or per month
 * (All), as the line chart's labels and series and the detailed view's table.
 */
const buildTrend = (chartJobs, periodValue, dates) => {
  if (periodValue === "ALL") return monthlyTrend(chartJobs, dates);
  const { day } = dates;
  const span = Math.min(periodDays(periodValue), 90);
  const weekly = span === 90;
  const n = weekly ? 13 : span;
  // Bucket i holds the jobs (n - 1 - i) days / weeks before asOf: days [b, b] or [7b, 7b + 6].
  const { created, completed, rejected } = countTrend(
    chartJobs.filter((j) => j.d <= periodDays(periodValue)),
    n,
    (d) => n - 1 - (weekly ? Math.floor(d / 7) : d),
  );
  const buckets = Array.from({ length: n }, (_, i) => {
    const b = n - 1 - i;
    return weekly ? [day(b * 7 + 6), day(b * 7)] : [day(b), day(b)];
  });
  const labels = buckets.map(([from, to]) => bucketLabel(from, to));
  return trendResult(weekly ? "Weekly" : "Daily", buckets, labels, created, completed, rejected);
};

const buildStatus = (chartJobs, periodValue, groups) => {
  const js = chartJobs.filter((j) => j.d <= periodDays(periodValue));
  const total = js.length;
  const counts = groups.map((g) => js.filter(g[2]).length);
  const max = Math.max(1, ...counts);
  return {
    total,
    rows: groups.map((g, i) => ({
      label: g[0],
      color: g[1],
      count: counts[i],
      pct: `${total ? Math.round((counts[i] / total) * 100) : 0}%`,
      width: `${((counts[i] / max) * 100).toFixed(0)}%`,
    })),
  };
};

const FINAL_STAGES = ["DN", "SR", "DR"];
const daysText = (n) => `${n} ${n === 1 ? "day" : "days"}`;

/**
 * Status Distribution expanded: per status its jobs, share, average and oldest pending time,
 * and the job rows of the picked status (`pick`, a status label; the first status with jobs
 * when none is picked or the picked one is empty). Pending time counts only jobs still open.
 */
const buildStatusDetails = (chartJobs, periodValue, groups, pick, role, fmt) => {
  const js = chartJobs.filter((j) => j.d <= periodDays(periodValue));
  const total = js.length;
  const rows = groups.map(([label, color, pred]) => {
    const jobs = js.filter(pred);
    const open = jobs.filter((j) => !FINAL_STAGES.includes(j.stage));
    const oldest = open.reduce((a, j) => (!a || j.age > a.age ? j : a), null);
    return {
      label,
      color,
      jobs,
      count: jobs.length,
      share: `${total ? Math.round((jobs.length / total) * 100) : 0}%`,
      avg: open.length ? daysText(Math.round(open.reduce((t, j) => t + j.age, 0) / open.length)) : "—",
      oldest: oldest ? `${oldest.no} · ${daysText(oldest.age)}` : "—",
    };
  });
  const picked = rows.find((r) => r.label === pick && r.count) || rows.find((r) => r.count) || null;
  return {
    total,
    rows: rows.map((r) => ({
      label: r.label,
      color: r.color,
      count: r.count,
      share: r.share,
      avg: r.avg,
      oldest: r.oldest,
      on: r.label === picked?.label,
    })),
    picked: picked ? { label: picked.label, rows: picked.jobs.map((j) => jobRow(j, role, fmt)) } : null,
  };
};

const buildCarriers = (chartJobs, periodValue, limit) => {
  const by = {};
  chartJobs
    .filter((j) => j.d <= periodDays(periodValue))
    .forEach((j) => {
      by[j.carrier] = (by[j.carrier] || 0) + 1;
    });
  const top = Object.keys(by)
    .map((name) => ({ name, count: by[name] }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
  const max = top.length ? top[0].count : 1;
  const total = sum(Object.values(by));
  return top.map((k) => ({
    ...k,
    width: `${((k.count / max) * 100).toFixed(0)}%`,
    share: total ? Number(((k.count / total) * 100).toFixed(2)) : 0,
  }));
};

/** Everything the page draws for the given jobs and UI state. */
export const buildDashboard = (jobList, state, asOf, executiveList = []) => {
  const jobs = asList(jobList);
  const executives = asList(executiveList);
  const { role } = state;
  const cfg = roleConfig(role);
  const dates = dateHelpers(asOf);
  const per = periodDays(state.period);
  const isHod = role === "sales_hod";
  const typeMatch = (j) => state.type === "ALL" || j.type === state.type;
  const execMatch = (j) => !isHod || state.exec === "ALL" || j.exec === Number(state.exec);

  // `jobs` is already this view's jobs for this user (backend scope).
  const scoped = jobs.filter((j) => typeMatch(j) && j.d <= per);
  const base = scoped.filter(execMatch);
  const count = (pred) => base.filter(pred).length;

  const draftCard = cfg.cards.find((c) => c.id === "draft");
  const tab = state.tab === "draft" || (state.tab === "team" && isHod) ? state.tab : "list";

  const cards = cfg.cards.map((c) => {
    const isDraft = c.id === "draft";
    return {
      id: c.id,
      label: c.label,
      hint: c.hint,
      count: count(c.pred),
      isDraft,
      on: isDraft ? tab === "draft" : tab === "list" && state.card === c.id,
      tips: c.subs.map((x) => ({ label: x.label, count: count(x.pred) })),
      color: CARD_TONES[c.tone][0],
    };
  });

  const active = tab === "list" ? cfg.cards.find((c) => c.id === state.card) : undefined;
  const subDef = active ? active.subs.find((x) => x.id === state.sub) : undefined;
  const subs =
    active && active.subs.length
      ? [{ id: "", label: "All pending", pred: active.pred }, ...active.subs].map((x) => ({
          id: x.id,
          label: `${x.label} (${count(x.pred)})`,
          on: state.sub === x.id,
        }))
      : [];

  const q = state.q.trim().toLowerCase();
  const listPred = tab === "draft" ? draftCard.pred : subDef ? subDef.pred : active ? active.pred : isLive;
  const list = base
    .filter(listPred)
    .filter((j) => !q || `${j.no} ${j.customer} ${j.carrier} ${j.execName}`.toLowerCase().includes(q));
  // The table pages the whole list itself; `page` is kept in range for the current list.
  const pageSize = state.pageSize || PAGE_SIZE;
  const page = Math.min(state.page, Math.max(0, Math.ceil(list.length / pageSize) - 1));
  const rows = list.map((j) => jobRow(j, role, dates.fmt));

  // Charts ignore the search box and the page-level period; each has its own period.
  const chartJobs = jobs.filter((j) => isLive(j) && typeMatch(j) && execMatch(j));
  const trend = buildTrend(chartJobs, state.pT, dates);
  const status = buildStatus(chartJobs, state.pS, statusGroups(role));
  // Worked out only while the Status Distribution is expanded.
  const statusDetails =
    state.modal === "status"
      ? buildStatusDetails(chartJobs, state.pS, statusGroups(role), state.statusPick, role, dates.fmt)
      : null;
  const carriers = buildCarriers(chartJobs, state.pC, 10);
  const carriersAll = buildCarriers(chartJobs, state.pC, Infinity);

  const team = !isHod
    ? []
    : executives.map((e) => {
        const mine = scoped.filter((j) => j.exec === e.id);
        const cnt = (stg) => mine.filter((j) => j.stage === stg).length;
        return {
          exec: String(e.id),
          name: e.name,
          total: mine.filter(isLive).length,
          drafts: cnt("DR"),
          pending: cnt("SP"),
          approved: mine.filter((j) => APPROVED_STAGES.includes(j.stage)).length,
          rejected: cnt("SR"),
          returned: cnt("RT"),
          completed: cnt("DN"),
        };
      });

  const drafts =
    role !== "sales_exec"
      ? []
      : base
          .filter(isStage("DR"))
          .map((j) => ({
            id: j.id,
            no: j.no,
            customer: j.customer,
            carrier: j.carrier,
            type: j.type,
            pol: j.pol,
            fpod: j.fpod,
            cont: j.cont,
            date: dates.fmt(j.d),
            saved: dates.fmt(j.savedD),
          }));

  const tabs = [{ id: "list", label: `${cfg.listTitle} (${count(isLive)})` }];
  if (isHod) tabs.push({ id: "team", label: "Sales Team Activity" });
  tabs.push({ id: "draft", label: `${role === "sales_exec" ? "My Drafts" : "In Draft"} (${count(draftCard.pred)})` });

  const modal = {
    trend: { title: "Export Trends — Detailed Data", periodKey: "pT" },
    status: { title: "Status Distribution — Job Details", periodKey: "pS" },
    carriers: { title: "Carrier Performance — All Carriers", periodKey: "pC" },
  }[state.modal];

  return {
    roleName: cfg.name,
    scopeLabel: cfg.scopeLabel,
    isHod,
    tab,
    tabs: tabs.map((t) => ({ ...t, on: t.id === tab })),
    showJobs: tab === "list" || (tab === "draft" && role !== "sales_exec"),
    showDrafts: tab === "draft" && role === "sales_exec",
    showTeam: tab === "team",
    cards,
    activeLabel: active ? active.label : "",
    subs,
    rows,
    page,
    pageSize,
    trend,
    status,
    statusDetails,
    carriers,
    carriersAll,
    modal: modal || null,
    team,
    drafts,
  };
};
