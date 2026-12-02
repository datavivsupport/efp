import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSelector } from "react-redux";
import { message } from "antd";
import KpiCards from "./KpiCards";
import TrendCard from "./TrendCard";
import StatusDistribution from "./StatusDistribution";
import TopCarriers from "./TopCarriers";
import JobsTable from "./JobsTable";
import RangeSelect from "./RangeSelect";
import {
  DEFAULT_RANGE,
  JOB_TYPE_OPTIONS,
  MIN_SEARCH,
  fetchSummary,
  fetchViews,
  rangeParams,
} from "./dashboardApi";
import { useDebounced, useRemote } from "./hooks";
import styles from "./EfpDashboard.module.css";

const VIEW_KEY = "efp_dashboard_view";
// Module-level so the request key is stable across renders.
const VIEWS_REQUEST = {};

const readStoredView = () => {
  try {
    return localStorage.getItem(VIEW_KEY);
  } catch {
    return null;
  }
};

const storeView = (view) => {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    /* storage unavailable: the default view is used next time */
  }
};

/**
 * Overview page: one dashboard per role (Sales Executive, Sales HOD, CS Team, CNF Team,
 * CS HOD, Accounts). The backend decides which views the user may open and which one is
 * the default (Sales HOD first); the last view picked is remembered per browser.
 */
const EfpDashboard = () => {
  const user = useSelector((state) => state.auth.user);
  const location = useLocation();
  const navigate = useNavigate();
  const shownLoginMessage = useRef(false);

  const [storedView] = useState(readStoredView);
  const [pickedView, setPickedView] = useState(null);
  const [search, setSearch] = useState("");
  const [jobType, setJobType] = useState("");
  const [range, setRange] = useState(DEFAULT_RANGE);
  const [tab, setTab] = useState("jobs");
  const [card, setCard] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const { data: viewsData, loading: viewsLoading } = useRemote(fetchViews, VIEWS_REQUEST);
  const views = viewsLoading ? null : viewsData?.views || [];
  // Last view picked here, else the one remembered in this browser, else the default.
  const view = [pickedView, storedView].find((key) => key && views?.some((v) => v.key === key))
    || viewsData?.default
    || null;

  const q = useDebounced(search.trim(), 400);

  useEffect(() => {
    if (!shownLoginMessage.current && location.state?.message) {
      shownLoginMessage.current = true;
      message.success(location.state.message);
      navigate(location.pathname, { replace: true });
    }
  }, [location.state, location.pathname, navigate]);

  // Filters shared by every widget; each chart adds its own date range on top.
  const baseParams = useMemo(() => {
    const p = { view };
    if (q.length >= MIN_SEARCH) p.q = q;
    if (jobType) p.job_type = jobType;
    return p;
  }, [view, q, jobType]);

  const pageParams = useMemo(() => ({ ...baseParams, ...rangeParams(range) }), [baseParams, range]);

  const { data: summaryData, loading: summaryLoading } = useRemote(
    fetchSummary,
    view ? pageParams : null,
    refreshKey,
  );
  // A summary for another view must not show this view's cards.
  const summary = summaryData?.view === view ? summaryData : null;

  const changeView = (next) => {
    setPickedView(next);
    storeView(next);
    setCard(null);
    setTab("jobs");
  };

  const reset = () => {
    setSearch("");
    setJobType("");
    setRange(DEFAULT_RANGE);
    setCard(null);
  };

  const selectCard = (key) => {
    setCard(key);
    setTab("jobs");
  };

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const current = views?.find((v) => v.key === view);
  const cardLabel = summary?.cards?.find((c) => c.key === card)?.label;

  if (views && !views.length) {
    return (
      <div className={styles.page}>
        <div className={`${styles.card} ${styles.noAccess}`}>
          <h1 className={styles.title}>Dashboard</h1>
          <p className={styles.subtitle}>No dashboard is set up for your role yet.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{current?.title || "Dashboard"}</h1>
          <p className={styles.subtitle}>{current?.subtitle || ""}</p>
        </div>
        {views?.length > 0 && (
          <label className={styles.viewPicker}>
            <span>Dashboard view</span>
            <select
              className={`${styles.select} ${styles.viewSelect}`}
              value={view || ""}
              onChange={(e) => changeView(e.target.value)}
            >
              {views.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      <section className={`${styles.card} ${styles.filterBar}`}>
        <input
          className={`${styles.input} ${styles.searchInput}`}
          type="search"
          placeholder="Search export no, customer, carrier…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search export number, customer or carrier"
        />
        <select
          className={styles.select}
          value={jobType}
          onChange={(e) => setJobType(e.target.value)}
          aria-label="Job type"
        >
          {JOB_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <RangeSelect value={range} onChange={setRange} />
        <button type="button" className={styles.resetButton} onClick={reset}>
          Reset
        </button>
      </section>
      {search.trim().length > 0 && search.trim().length < MIN_SEARCH && (
        <p className={styles.searchHint}>Type at least {MIN_SEARCH} characters to search.</p>
      )}

      <KpiCards
        cards={summary?.cards || []}
        loading={summaryLoading && !summary}
        active={card}
        onSelect={selectCard}
      />

      {view && (
        <div className={styles.chartGrid}>
          <TrendCard baseParams={baseParams} globalRange={range} refreshKey={refreshKey} />
          <StatusDistribution
            baseParams={baseParams}
            globalRange={range}
            pageSummary={summary}
            refreshKey={refreshKey}
          />
          <TopCarriers baseParams={baseParams} globalRange={range} refreshKey={refreshKey} />
        </div>
      )}

      {view && (
        <JobsTable
          params={pageParams}
          tabs={summary?.tabs || []}
          tab={tab}
          onTabChange={setTab}
          card={card}
          cardLabel={cardLabel}
          onClearCard={() => setCard(null)}
          user={user}
          refreshKey={refreshKey}
          onChanged={refresh}
        />
      )}
    </div>
  );
};

export default EfpDashboard;
