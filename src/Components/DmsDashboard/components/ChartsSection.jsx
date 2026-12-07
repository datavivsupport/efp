import Select from "./Select";
import { AllCarriers, CarrierBars, StatusBars, TrendChart, TrendDetails } from "./Charts";
import { Icon } from "@iconify/react";
import { PERIOD_OPTIONS } from "../dashboardModel";
import styles from "../DmsDashboard.module.css";

const ExpandIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </svg>
);

/** A section icon on the app's teal tile, as on the Approval page's section headers. */
const IconTile = ({ icon }) => (
  <span className={styles.iconTile} aria-hidden="true">
    <Icon icon={icon} />
  </span>
);

const CHART_ICONS = { trend: "mdi:chart-line", status: "mdi:chart-bar", carriers: "mdi:trophy-outline" };

/**
 * The header band holds the title and the expand button; the period sits just under it, so the
 * band stays one line high in the narrow Status and Carriers panels too.
 */
const ChartHeader = ({ title, icon, note, name, period, onPeriod, onExpand, expandText }) => (
  <>
    <div className={`${styles.between} ${styles.panelHead}`}>
      <h2 className={styles.chartTitle}>
        <IconTile icon={icon} />
        {title}
        {note && <span className={`${styles.small} ${styles.chartNote}`}> {note}</span>}
      </h2>
      <button type="button" className={`${styles.btn} ${styles.btnSm}`} aria-label={`Expand ${name}`} onClick={onExpand}>
        <ExpandIcon />
        {expandText}
      </button>
    </div>
    <div className={styles.chartControls}>
      <Select
        label={`${name} period`}
        value={period}
        onChange={onPeriod}
        options={PERIOD_OPTIONS}
        height={36}
        style={{ width: 150 }}
      />
    </div>
  </>
);

/**
 * The three charts side by side, or one chart expanded to full width.
 * periods: { pT, pS, pC }; onPeriod(key, value); onOpen(modalKey); onClose().
 */
const ChartsSection = ({ trend, status, carriers, carriersAll, periods, modal, modalKey, onPeriod, onOpen, onClose }) => {
  if (modal) {
    return (
      <section className={`${styles.panel} ${styles.col} ${styles.big}`} aria-label="Expanded chart">
        <div className={`${styles.between} ${styles.panelHead}`}>
          <h2 className={styles.chartTitle}>
            {CHART_ICONS[modalKey] && <IconTile icon={CHART_ICONS[modalKey]} />}
            {modal.title}
          </h2>
          <div className={styles.chartControls}>
            <Select
              label="Chart period"
              value={periods[modal.periodKey]}
              onChange={(v) => onPeriod(modal.periodKey, v)}
              options={PERIOD_OPTIONS}
              height={36}
        style={{ width: 150 }}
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
        {modalKey === "trend" && <TrendDetails trend={trend} />}
        {modalKey === "status" && (
          <div style={{ maxWidth: 900 }}>
            <StatusBars status={status} labelWidth={220} />
          </div>
        )}
        {modalKey === "carriers" && <AllCarriers carriers={carriersAll} />}
      </section>
    );
  }

  return (
    <section className={styles.charts}>
      <div className={`${styles.panel} ${styles.chartTrend}`}>
        <ChartHeader
          title={`Export Trends (${trend.unit})`}
          icon={CHART_ICONS.trend}
          name="Export Trends"
          period={periods.pT}
          onPeriod={(v) => onPeriod("pT", v)}
          onExpand={() => onOpen("trend")}
        />
        <TrendChart trend={trend} height={320} />
      </div>
      <div className={styles.panel}>
        <ChartHeader
          title="Status Distribution"
          icon={CHART_ICONS.status}
          name="Status Distribution"
          period={periods.pS}
          onPeriod={(v) => onPeriod("pS", v)}
          onExpand={() => onOpen("status")}
        />
        <StatusBars status={status} labelWidth={152} />
      </div>
      <div className={styles.panel}>
        <ChartHeader
          title="Top Carriers"
          note="(Top 10)"
          icon={CHART_ICONS.carriers}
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
