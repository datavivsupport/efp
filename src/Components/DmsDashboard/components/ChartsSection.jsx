import Select from "./Select";
import { CarrierBars, StatusBars, TrendChart } from "./Charts";
import { PERIOD_OPTIONS } from "../dashboardModel";
import styles from "../DmsDashboard.module.css";

const ExpandIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);

const ChartHeader = ({ title, note, name, period, onPeriod, onExpand, expandText }) => (
  <div className={styles.between}>
    <h2>
      {title}
      {note && <span className={`${styles.small} ${styles.chartNote}`}> {note}</span>}
    </h2>
    <div className={styles.chartControls}>
      <Select
        label={`${name} period`}
        value={period}
        onChange={onPeriod}
        options={PERIOD_OPTIONS}
        className={styles.ctlSm}
      />
      <button type="button" className={`${styles.btn} ${styles.btnSm}`} aria-label={`Expand ${name}`} onClick={onExpand}>
        <ExpandIcon />
        {expandText}
      </button>
    </div>
  </div>
);

/**
 * The three charts side by side, or one chart expanded to full width.
 * periods: { pT, pS, pC }; onPeriod(key, value); onOpen(modalKey); onClose().
 */
const ChartsSection = ({ trend, status, carriers, carriersAll, periods, modal, modalKey, onPeriod, onOpen, onClose }) => {
  if (modal) {
    return (
      <section className={`${styles.panel} ${styles.col} ${styles.big}`} aria-label="Expanded chart">
        <div className={styles.between}>
          <h2>{modal.title}</h2>
          <div className={styles.chartControls}>
            <Select
              label="Chart period"
              value={periods[modal.periodKey]}
              onChange={(v) => onPeriod(modal.periodKey, v)}
              options={PERIOD_OPTIONS}
              className={styles.ctlSm}
            />
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm} ${styles.btnTeal}`}
              style={{ padding: "0 16px" }}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
        {modalKey === "trend" && <TrendChart trend={trend} height={420} />}
        {modalKey === "status" && (
          <div style={{ maxWidth: 900 }}>
            <StatusBars status={status} labelWidth={220} />
          </div>
        )}
        {modalKey === "carriers" && (
          <>
            <div className={styles.muted}>All carriers, by number of jobs</div>
            <CarrierBars carriers={carriersAll} labelWidth={160} />
          </>
        )}
      </section>
    );
  }

  return (
    <section className={styles.charts}>
      <div className={styles.panel} style={{ flex: "2 1 420px" }}>
        <ChartHeader
          title={`Export Trends (${trend.unit})`}
          name="Export Trends"
          period={periods.pT}
          onPeriod={(v) => onPeriod("pT", v)}
          onExpand={() => onOpen("trend")}
        />
        <TrendChart trend={trend} height={190} />
      </div>
      <div className={styles.panel} style={{ flex: "1.3 1 320px" }}>
        <ChartHeader
          title="Status Distribution"
          name="Status Distribution"
          period={periods.pS}
          onPeriod={(v) => onPeriod("pS", v)}
          onExpand={() => onOpen("status")}
        />
        <StatusBars status={status} labelWidth={152} />
      </div>
      <div className={styles.panel} style={{ flex: "1.4 1 320px" }}>
        <ChartHeader
          title="Top Carriers"
          note="(Top 10)"
          name="Top Carriers"
          period={periods.pC}
          onPeriod={(v) => onPeriod("pC", v)}
          onExpand={() => onOpen("carriers")}
          expandText="View All"
        />
        <CarrierBars carriers={carriers} labelWidth={104} />
      </div>
    </section>
  );
};

export default ChartsSection;
