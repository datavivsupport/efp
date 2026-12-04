import JobListTable from "./JobListTable";
import styles from "../DmsDashboard.module.css";

/**
 * Job list for the active tab / card, with the card filter chip and sub-stage pills above
 * it (JobListTable). page / pageSize live in the page state so a filter change starts again
 * at page 1.
 */
const JobsTable = ({ rows, page, pageSize, activeLabel, subs, onClearCard, onSub, onPage, onView }) => {
  return (
    <>
      {activeLabel && (
        <div>
          <span className={styles.filterChip}>
            Showing: {activeLabel}
            <button type="button" onClick={onClearCard} aria-label="Clear card filter">
              ×
            </button>
          </span>
        </div>
      )}

      {subs.length > 0 && (
        <div className={styles.pills} role="group" aria-label="Pending stage">
          {subs.map((s) => (
            <button
              key={s.id || "all"}
              type="button"
              className={`${styles.pill} ${s.on ? styles.pillOn : ""}`}
              aria-pressed={s.on}
              onClick={() => onSub(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      <JobListTable rows={rows} page={page} pageSize={pageSize} onPage={onPage} onView={onView} />
    </>
  );
};

export default JobsTable;
