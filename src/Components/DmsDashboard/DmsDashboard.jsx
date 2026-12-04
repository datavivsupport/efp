import { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router";
import { message, Modal, Spin } from "antd";
import DashboardHeader from "./components/DashboardHeader";
import DashboardFilters from "./components/DashboardFilters";
import SummaryCards from "./components/SummaryCards";
import ChartsSection from "./components/ChartsSection";
import JobsTable from "./components/JobsTable";
import DraftsTable from "./components/DraftsTable";
import TeamActivityTable from "./components/TeamActivityTable";
import ErrorPanel from "./components/ErrorPanel";
import DashboardErrorBoundary from "./components/DashboardErrorBoundary";
import { resolveApprovalRoute } from "../Approval/utils/resolveApprovalRoute";
import {
  deleteDraft,
  describeDashboardError,
  fetchDashboardJobs,
  fetchDashboardViews,
  goToLogin,
} from "./dashboardApi";
import {
  DEFAULT_PERIOD,
  INITIAL_STATE,
  buildDashboard,
  executiveOptions,
  normalizeExecutives,
  normalizeJobs,
  normalizeViews,
  roleConfig,
} from "./dashboardModel";
import styles from "./DmsDashboard.module.css";

const FONT_ID = "dms-dashboard-font";
const FONT_URL = "https://fonts.googleapis.com/css2?family=Maven+Pro:wght@400;500;600;700&display=swap";

/** The prototype's font, added once to <head>. */
const useDashboardFont = () => {
  useEffect(() => {
    if (document.getElementById(FONT_ID)) return;
    const link = document.createElement("link");
    link.id = FONT_ID;
    link.rel = "stylesheet";
    link.href = FONT_URL;
    document.head.appendChild(link);
  }, []);
};

/*
 * The selected view is page state, not part of the URL. It is remembered per user for this
 * browser tab (sessionStorage), so a refresh stays on it; a closed tab starts from the
 * user's default view again.
 */
const viewKey = (user) => `dms-dashboard:view:${user?.id ?? "me"}`;
const rememberedView = (user) => {
  try {
    return sessionStorage.getItem(viewKey(user));
  } catch {
    return null;
  }
};
const rememberView = (user, view) => {
  try {
    sessionStorage.setItem(viewKey(user), view);
  } catch {
    /* storage unavailable (private mode, quota): the view just isn't remembered */
  }
};

const EMPTY_SOURCE = { loading: false, error: null, asOf: null, jobs: [], executives: [] };

/** Filters, cards, tabs and paging back to their defaults (the role stays). */
const RESET_STATE = {
  tab: "list",
  pT: DEFAULT_PERIOD,
  pS: DEFAULT_PERIOD,
  pC: DEFAULT_PERIOD,
  card: "",
  sub: "",
  q: "",
  type: "ALL",
  period: DEFAULT_PERIOD,
  exec: "ALL",
  page: 0,
  modal: "",
};

const DRAW_ERROR = {
  title: "This dashboard could not be displayed",
  text: "Some of the data could not be shown. Try again, or contact the support team if it keeps happening.",
  retry: true,
};

/** Jobs open in a new tab, as on the Overview dashboard (EfpDashboard/JobsTable). */
const openInNewTab = (path) => window.open(`${window.location.origin}${path}`, "_blank", "noopener,noreferrer");

/** The screen the job's other links open; the approval page by id if the route cannot be worked out. */
const jobPath = (row, user) => {
  try {
    return resolveApprovalRoute(row.route, user) || `/approval?id=${row.id}`;
  } catch (err) {
    console.error("DMS dashboard: could not resolve the job route", err);
    return `/approval?id=${row.id}`;
  }
};

const Message = ({ children }) => (
  <div className={styles.root}>
    <div className={styles.empty}>{children}</div>
  </div>
);

/**
 * A failed call's message - or null when there is nothing to show: a logged-out user is
 * sent to login, and a request cancelled on purpose (logout, page left) is ignored.
 */
const failure = (err) => {
  const error = describeDashboardError(err);
  if (error.auth) {
    goToLogin();
    return null;
  }
  return error.cancelled ? null : error;
};

/**
 * Role-wise DMS dashboard. The views a user may open and each view's jobs come from the
 * backend (dms-dashboard/views/, dms-dashboard/jobs/); everything on the page is then worked
 * out from that job list by dashboardModel.js. The selected view is page state, remembered
 * for the tab (see rememberedView) - it is never put in the URL.
 *
 * Whatever the API does - fails, hangs, or sends something unexpected - the page stays up:
 * the header stays, the failure is explained in place with Retry, and a drawing error is
 * held inside the dashboard body (DashboardErrorBoundary) instead of reaching the app's root.
 */
const DmsDashboard = () => {
  useDashboardFont();
  const user = useSelector((s) => s.auth?.user);
  const location = useLocation();
  const navigate = useNavigate();

  const [access, setAccess] = useState({ loading: true, error: null, views: [] });
  const [source, setSource] = useState({ ...EMPTY_SOURCE, loading: true });
  const [viewsKey, setViewsKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState(INITIAL_STATE);
  const update = (patch) => setState((prev) => ({ ...prev, ...patch }));
  const { role } = state;

  // An old link may still carry ?view=...: drop it from the address bar (it is not used).
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has("view")) return;
    params.delete("view");
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : "" }, { replace: true });
  }, [location.pathname, location.search, navigate]);

  // 1. Which views this user may open; start on the one this tab last showed, if still allowed.
  useEffect(() => {
    let live = true;
    setAccess((prev) => ({ ...prev, loading: true, error: null }));
    fetchDashboardViews()
      .then((data) => {
        if (!live) return;
        const { views, default: fallback } = normalizeViews(data);
        const remembered = rememberedView(user);
        const first = views.some((v) => v.value === remembered) ? remembered : fallback;
        setAccess({ loading: false, error: null, views });
        update({ role: first });
      })
      .catch((err) => {
        if (!live) return;
        setAccess({ loading: false, error: failure(err), views: [] });
      });
    return () => {
      live = false;
    };
    // Runs on load and on Retry; later view changes come from this page's own picker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewsKey]);

  // 2. The selected view's jobs - again whenever the view changes, on Retry, or after a delete.
  useEffect(() => {
    if (!role) return undefined;
    let live = true;
    setSource((prev) => ({ ...prev, loading: true, error: null }));
    fetchDashboardJobs(role)
      .then((data) => {
        if (!live) return;
        setSource({
          loading: false,
          error: null,
          asOf: data.as_of ?? null,
          jobs: normalizeJobs(data.jobs, data.as_of),
          executives: normalizeExecutives(data.executives),
        });
      })
      .catch((err) => {
        if (!live) return;
        setSource({ ...EMPTY_SOURCE, error: failure(err) });
      });
    return () => {
      live = false;
    };
  }, [role, reloadKey]);

  // Worked out here rather than in a child, so a throw is caught here and shown as DRAW_ERROR.
  const built = useMemo(() => {
    if (!role) return null;
    try {
      return { v: buildDashboard(source.jobs, state, source.asOf, source.executives), error: null };
    } catch (err) {
      console.error("DMS dashboard: could not build the view", err);
      return { v: null, error: DRAW_ERROR };
    }
  }, [role, source, state]);
  const execOptions = useMemo(() => executiveOptions(source.executives), [source.executives]);

  if (access.loading)
    return (
      <Message>
        <Spin />
      </Message>
    );
  if (access.error)
    return (
      <div className={styles.root}>
        <main className={styles.main}>
          <section>
            <h1>DMS Dashboard</h1>
          </section>
          <ErrorPanel error={access.error} onRetry={() => setViewsKey((k) => k + 1)} />
        </main>
      </div>
    );
  if (!access.views.length || !built) return <Message>No dashboard is assigned to you.</Message>;

  const cfg = roleConfig(role);
  const v = built.v;

  const changeRole = (next) => {
    update({ role: next, tab: "list", card: "", sub: "", exec: "ALL", page: 0 });
    rememberView(user, next);
  };

  /** Retry after a failed load or a drawing error: defaults again, then fetch again. */
  const retry = () => {
    update(RESET_STATE);
    setReloadKey((k) => k + 1);
  };

  /** As on the Approval dashboard's table: a draft opens in Sales Input, any other job by its route. */
  const viewJob = (row) => openInNewTab(row.isDraft ? `/sales-input?id=${row.id}` : jobPath(row, user));

  const continueDraft = (draft) => openInNewTab(`/sales-input?id=${draft.id}`);

  const confirmDeleteDraft = (draft) =>
    Modal.confirm({
      title: "Delete Draft",
      content: "Are you sure you want to delete this draft? This action cannot be undone.",
      okText: "Delete",
      okType: "danger",
      onOk: async () => {
        try {
          await deleteDraft(draft.id);
          message.success("Draft deleted");
          setReloadKey((k) => k + 1);
        } catch (err) {
          const error = failure(err);
          if (error) message.error(`Draft not deleted: ${error.text}`);
        }
      },
    });

  const pickCard = (c) =>
    update(
      c.isDraft
        ? { tab: c.on ? "list" : "draft", card: "", sub: "", page: 0 }
        : { tab: "list", card: c.on ? "" : c.id, sub: "", page: 0 },
    );

  const reset = () => update(RESET_STATE);

  const body = () => {
    if (source.error) return <ErrorPanel error={source.error} onRetry={retry} />;
    if (built.error || !v) return <ErrorPanel error={built.error || DRAW_ERROR} onRetry={retry} />;
    return (
      <DashboardErrorBoundary resetKey={`${role}:${reloadKey}`} onRetry={retry}>
        <DashboardFilters
          q={state.q}
          type={state.type}
          period={state.period}
          exec={state.exec}
          isHod={v.isHod}
          execOptions={execOptions}
          onSearch={(q) => update({ q, page: 0 })}
          onType={(type) => update({ type, page: 0 })}
          onPeriod={(period) => update({ period, pT: period, pS: period, pC: period, page: 0 })}
          onExec={(exec) => update({ exec, page: 0 })}
          onReset={reset}
        />

        <SummaryCards cards={v.cards} onPick={pickCard} />

        <ChartsSection
          trend={v.trend}
          status={v.status}
          statusDetails={v.statusDetails}
          carriers={v.carriers}
          carriersAll={v.carriersAll}
          periods={{ pT: state.pT, pS: state.pS, pC: state.pC }}
          modal={v.modal}
          modalKey={state.modal}
          onPeriod={(key, value) => update({ [key]: value })}
          onOpen={(modal) => update({ modal })}
          onClose={() => update({ modal: "", statusPick: "" })}
          onStatusPick={(statusPick) => update({ statusPick })}
          onViewJob={viewJob}
        />

        <section className={`${styles.panel} ${styles.col}`} style={{ gap: 12 }}>
          <div className={styles.tabs} role="tablist" aria-label="Job lists">
            {v.tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={t.on}
                className={`${styles.tab} ${t.on ? styles.tabOn : ""}`}
                onClick={() => update({ tab: t.id, card: "", sub: "", page: 0 })}
              >
                {t.label}
              </button>
            ))}
          </div>

          {v.showJobs && (
            <JobsTable
              rows={v.rows}
              page={v.page}
              pageSize={v.pageSize}
              activeLabel={v.activeLabel}
              subs={v.subs}
              onClearCard={() => update({ card: "", sub: "", page: 0 })}
              onSub={(sub) => update({ sub, page: 0 })}
              onPage={(page, pageSize) => update({ page, pageSize })}
              onView={viewJob}
            />
          )}

          {v.showDrafts && <DraftsTable drafts={v.drafts} onContinue={continueDraft} onDelete={confirmDeleteDraft} />}

          {v.showTeam && (
            <TeamActivityTable
              team={v.team}
              onViewJobs={(exec) => update({ exec, tab: "list", card: "", sub: "", page: 0 })}
            />
          )}
        </section>
      </DashboardErrorBoundary>
    );
  };

  return (
    <div className={styles.root}>
      <Spin spinning={source.loading}>
        <main className={styles.main}>
          <DashboardHeader
            roleName={cfg.name}
            scopeLabel={cfg.scopeLabel}
            role={role}
            views={access.views}
            onRoleChange={changeRole}
          />
          {body()}
        </main>
      </Spin>
    </div>
  );
};

export default DmsDashboard;
