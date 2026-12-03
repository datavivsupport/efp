import { useEffect, useMemo, useState } from "react";
import { message, Spin } from "antd";
import DashboardHeader from "./components/DashboardHeader";
import DashboardFilters from "./components/DashboardFilters";
import SummaryCards from "./components/SummaryCards";
import ChartsSection from "./components/ChartsSection";
import JobsTable from "./components/JobsTable";
import DraftsTable from "./components/DraftsTable";
import TeamActivityTable from "./components/TeamActivityTable";
import { fetchDashboardJobs } from "./dashboardApi";
import { DEFAULT_PERIOD, INITIAL_STATE, buildDashboard, normalizeJobs } from "./dashboardModel";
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

const notConnected = () => message.info("This opens the job once the dashboard API is connected.");

/** Role-wise DMS dashboard (client proposal), on sample JSON data for now. */
const DmsDashboard = () => {
  useDashboardFont();

  const [source, setSource] = useState({ loading: true, asOf: null, jobs: [] });
  const [state, setState] = useState(INITIAL_STATE);
  const update = (patch) => setState((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    let live = true;
    fetchDashboardJobs()
      .then(({ asOf, jobs }) => {
        if (live) setSource({ loading: false, asOf, jobs: normalizeJobs(jobs, asOf) });
      })
      .catch(() => {
        if (live) setSource({ loading: false, asOf: null, jobs: [] });
        message.error("Failed to load dashboard data");
      });
    return () => {
      live = false;
    };
  }, []);

  const v = useMemo(() => buildDashboard(source.jobs, state, source.asOf), [source, state]);

  if (source.loading) {
    return (
      <div className={styles.root}>
        <div className={styles.empty}>
          <Spin />
        </div>
      </div>
    );
  }

  const pickCard = (c) =>
    update(
      c.isDraft
        ? { tab: c.on ? "list" : "draft", card: "", sub: "", page: 0 }
        : { tab: "list", card: c.on ? "" : c.id, sub: "", page: 0 },
    );

  const reset = () =>
    update({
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
    });

  return (
    <div className={styles.root}>
      <main className={styles.main}>
        <DashboardHeader
          roleName={v.roleName}
          scopeLabel={v.scopeLabel}
          role={state.role}
          onRoleChange={(role) => update({ role, tab: "list", card: "", sub: "", exec: "ALL", page: 0 })}
        />

        <DashboardFilters
          q={state.q}
          type={state.type}
          period={state.period}
          exec={state.exec}
          isHod={v.isHod}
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
          carriers={v.carriers}
          carriersAll={v.carriersAll}
          periods={{ pT: state.pT, pS: state.pS, pC: state.pC }}
          modal={v.modal}
          modalKey={state.modal}
          onPeriod={(key, value) => update({ [key]: value })}
          onOpen={(modal) => update({ modal })}
          onClose={() => update({ modal: "" })}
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
              empty={v.empty}
              showing={v.showing}
              activeLabel={v.activeLabel}
              subs={v.subs}
              onClearCard={() => update({ card: "", sub: "", page: 0 })}
              onSub={(sub) => update({ sub, page: 0 })}
              onPrev={() => update({ page: Math.max(0, v.page - 1) })}
              onNext={() => update({ page: Math.min(v.pages - 1, v.page + 1) })}
              onView={notConnected}
            />
          )}

          {v.showDrafts && <DraftsTable drafts={v.drafts} onContinue={notConnected} onDelete={notConnected} />}

          {v.showTeam && (
            <TeamActivityTable
              team={v.team}
              onViewJobs={(exec) => update({ exec, tab: "list", card: "", sub: "", page: 0 })}
            />
          )}
        </section>
      </main>
    </div>
  );
};

export default DmsDashboard;
