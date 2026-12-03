import dayjs from "../../dayjs-config";

/*
 * Role-wise DMS dashboard logic, ported from the client prototype (EFP_DMS_Dashboard 1.html).
 * Everything here is pure: jobs + UI state in, view data out. The jobs come from
 * dashboardApi.js, already scoped by the backend to the selected view and user, so no
 * view here filters jobs by "who I am" - that is the server's job.
 */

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

export const DEFAULT_PERIOD = "30";

export const INITIAL_STATE = {
  role: "",
  card: "",
  q: "",
  type: "ALL",
  period: DEFAULT_PERIOD,
  exec: "ALL",
  page: 0,
  sub: "",
  pT: DEFAULT_PERIOD,
  pS: DEFAULT_PERIOD,
  pC: DEFAULT_PERIOD,
  modal: "",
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

/** Status chip text / background. */
const STATUS_TONES = {
  pending: ["#b54708", "#fffaeb"],
  ok: ["#067647", "#ecfdf3"],
  bad: ["#b42318", "#fef3f2"],
  info: ["#175cd3", "#eff8ff"],
  mute: ["#475467", "#f2f4f7"],
};

export const CHART_COLORS = { created: "#6366f1", completed: "#12b76a", rejected: "#f04438", carrier: "#17a2b8" };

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const dateHelpers = (asOf) => {
  const ref = refDay(asOf);
  const day = (d) => ref.subtract(d, "day");
  return {
    year: ref.year(),
    fmt: (d) => day(d).format("DD-MM-YYYY"),
    short: (d) => {
      const t = day(d);
      return `${String(t.date()).padStart(2, "0")} ${MONTHS[t.month()]}`;
    },
  };
};

/** One table row: who the job is pending with and its status, as this view sees it. */
const jobRow = (j, role, fmt) => {
  let pw = "—";
  let status = "In Progress";
  let tone = "info";
  const st = j.stage;
  if (st === "DR") {
    pw = role === "sales_exec" ? "Me (Draft)" : "Sales Executive (Draft)";
    status = "Draft";
    tone = "mute";
  } else if (st === "SP") {
    pw = j.csUpd ? "Sales HOD" : "Sales HOD & CS Team";
    status = "Pending";
    tone = "pending";
  } else if (st === "RT") {
    pw = "Sales Executive";
    status = `Rejected by ${j.by || "CS / CNF"} Team`;
    tone = "bad";
  } else if (st === "SR") {
    pw = "Closed";
    status = j.by === "SALES" ? "Closed by Sales Executive" : "Rejected by Sales HOD";
    tone = "bad";
  } else if (st === "LL") {
    pw = j.csUpd ? "CNF Team (Load List)" : "CNF Team (Load List) & CS Team";
  } else if (st === "CB") {
    pw = "CS Team (Booking)";
  } else if (st === "CD") {
    pw = "CS Team (Documents)";
  } else if (st === "HP") {
    pw = j.reapp ? "CS HOD (Re-approval)" : "CS HOD";
    status = "Pending";
    tone = "pending";
  } else if (st === "HR") {
    pw = "CS Team (Correction)";
    status = "Rejected by CS HOD";
    tone = "bad";
  } else if (st === "AP") {
    pw = "Accounts";
    status = "Pending";
    tone = "pending";
  } else if (st === "AR") {
    pw = "CS Team (Correction)";
    status = "Rejected by Accounts";
    tone = "bad";
  } else if (st === "PD") {
    pw = j.csDocs && j.cnfDocs ? "CS/CNF (Pending Docs)" : j.csDocs ? "CS (Pending Docs)" : "CNF (Pending Docs)";
    status = "Pending Docs";
    tone = "pending";
  } else if (st === "DN") {
    pw = "Completed";
    status = "Workflow Completed";
    tone = "ok";
  }
  if (role === "sales_exec") {
    if (st === "SP") pw = "Sales HOD";
    else if (st === "RT") pw = "Me (Action needed)";
    else if (st !== "DR" && st !== "SR" && st !== "DN") {
      pw = "In Process";
      status = "Approved";
      tone = "ok";
    }
  }
  const final = st === "DN" || st === "SR" || st === "DR";
  return {
    id: j.id,
    no: j.no,
    customer: j.customer,
    type: j.type,
    carrier: j.carrier,
    execName: j.execName,
    date: fmt(j.d),
    pendingWith: pw,
    status,
    fg: STATUS_TONES[tone][0],
    bg: STATUS_TONES[tone][1],
    since: final ? "—" : `${j.age} ${j.age === 1 ? "day" : "days"}`,
    route: j.route,
  };
};

const sum = (a) => a.reduce((x, y) => x + y, 0);

/** Created / completed / rejected per day (or per week for 90+ days). */
const buildTrend = (chartJobs, periodValue, { short, year }) => {
  const p = periodDays(periodValue);
  const span = Math.min(p, 90);
  const weekly = span === 90;
  const n = weekly ? 13 : span;
  const created = new Array(n).fill(0);
  const completed = new Array(n).fill(0);
  const rejected = new Array(n).fill(0);
  const put = (arr, d) => {
    const bucket = weekly ? Math.floor(d / 7) : d;
    const i = n - 1 - bucket;
    if (i >= 0 && i < n) arr[i]++;
  };
  chartJobs
    .filter((j) => j.d <= p)
    .forEach((j) => {
      put(created, j.d);
      if (j.stage === "DN") put(completed, j.closed);
      if (j.stage === "SR" || j.stage === "RT") put(rejected, j.closed);
    });
  let yMax = Math.max(2, ...created, ...completed, ...rejected);
  if (yMax % 2) yMax++;
  const points = (a) =>
    a.map((v, i) => `${((i / (n - 1)) * 100).toFixed(2)},${(100 - (v / yMax) * 100).toFixed(2)}`).join(" ");
  return {
    unit: weekly ? "Weekly" : "Daily",
    range: `${short(span - 1)} – ${short(0)} ${year}`,
    nCreated: sum(created),
    nCompleted: sum(completed),
    nRejected: sum(rejected),
    yMax,
    yMid: yMax / 2,
    xLabels: [1, 0.75, 0.5, 0.25, 0].map((f) => short(Math.round((span - 1) * f))),
    ptsCreated: points(created),
    ptsCompleted: points(completed),
    ptsRejected: points(rejected),
  };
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
  return top.map((k) => ({ ...k, width: `${((k.count / max) * 100).toFixed(0)}%` }));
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
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(state.page, pages - 1);
  const rows = list.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE).map((j) => jobRow(j, role, dates.fmt));
  const from = list.length ? page * PAGE_SIZE + 1 : 0;

  // Charts ignore the search box and the page-level period; each has its own period.
  const chartJobs = jobs.filter((j) => isLive(j) && typeMatch(j) && execMatch(j));
  const trend = buildTrend(chartJobs, state.pT, dates);
  const status = buildStatus(chartJobs, state.pS, statusGroups(role));
  const carriers = buildCarriers(chartJobs, state.pC, 10);
  const carriersAll = buildCarriers(chartJobs, state.pC, 99);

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
    trend: { title: `Export Trends (${trend.unit})`, periodKey: "pT" },
    status: { title: "Status Distribution", periodKey: "pS" },
    carriers: { title: "Carriers Performance (All)", periodKey: "pC" },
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
    pages,
    empty: list.length === 0,
    showing: `Showing ${from}–${Math.min(list.length, page * PAGE_SIZE + PAGE_SIZE)} of ${list.length} · Page ${page + 1} of ${pages}`,
    trend,
    status,
    carriers,
    carriersAll,
    modal: modal || null,
    team,
    drafts,
  };
};
