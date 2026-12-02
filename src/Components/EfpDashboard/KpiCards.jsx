import { TONES } from "./dashboardApi";
import styles from "./EfpDashboard.module.css";

/** One card per entry from dashboard/summary. Clicking a card filters the jobs table. */
const KpiCards = ({ cards = [], loading, active, onSelect }) => (
  <div className={styles.kpiGrid}>
    {cards.map((card) => {
      const isActive = active === card.key;
      return (
        <button
          type="button"
          key={card.key}
          className={`${styles.kpiCard} ${isActive ? styles.kpiCardActive : ""}`}
          style={{ "--tone": TONES[card.tone] || TONES.grey }}
          onClick={() => onSelect(isActive ? null : card.key)}
          title={isActive ? "Show all jobs" : `Show ${card.label} jobs`}
        >
          <span className={styles.kpiLabel}>{card.label}</span>
          <span className={styles.kpiValue}>{loading ? "…" : card.value}</span>
          <span className={styles.kpiHint}>{card.hint}</span>
        </button>
      );
    })}
  </div>
);

export default KpiCards;
