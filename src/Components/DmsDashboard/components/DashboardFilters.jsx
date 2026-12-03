import Select from "./Select";
import { EXECUTIVE_OPTIONS, JOB_TYPE_OPTIONS, PERIOD_OPTIONS } from "../dashboardModel";
import styles from "../DmsDashboard.module.css";

/** Search, job type, period and (Sales HOD only) sales executive filters. */
const DashboardFilters = ({ q, type, period, exec, isHod, onSearch, onType, onPeriod, onExec, onReset }) => (
  <section className={`${styles.panel} ${styles.filters}`} aria-label="Filters">
    <input
      type="search"
      className={`${styles.ctl} ${styles.search}`}
      aria-label="Search jobs"
      placeholder="Search export no, customer, carrier…"
      value={q}
      onChange={(e) => onSearch(e.target.value)}
    />
    <Select label="Job type" value={type} onChange={onType} options={JOB_TYPE_OPTIONS} style={{ flex: "1 1 160px" }} />
    <Select label="Period" value={period} onChange={onPeriod} options={PERIOD_OPTIONS} style={{ flex: "1 1 160px" }} />
    {isHod && (
      <Select
        label="Sales executive"
        value={exec}
        onChange={onExec}
        options={EXECUTIVE_OPTIONS}
        style={{ flex: "1 1 180px" }}
      />
    )}
    <button type="button" className={styles.btn} onClick={onReset}>
      Reset
    </button>
  </section>
);

export default DashboardFilters;
