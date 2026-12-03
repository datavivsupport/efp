import styles from "../DmsDashboard.module.css";

/** Job list for the active tab / card, with the sub-stage pills and pager above it. */
const JobsTable = ({ rows, empty, showing, activeLabel, subs, onClearCard, onSub, onPrev, onNext, onView }) => (
  <>
    <div className={styles.between}>
      <div>
        {activeLabel && (
          <button type="button" className={styles.chipBtn} onClick={onClearCard}>
            {activeLabel} · Clear filter
          </button>
        )}
      </div>
      <div className={`${styles.muted} ${styles.pager}`}>
        <span>{showing}</span>
        <button type="button" className={styles.pg} aria-label="Previous page" onClick={onPrev}>
          ‹
        </button>
        <button type="button" className={styles.pg} aria-label="Next page" onClick={onNext}>
          ›
        </button>
      </div>
    </div>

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

    <div className={styles.scroll}>
      <table className={styles.table} style={{ minWidth: 1100 }}>
        <thead>
          <tr>
            <th>Export Number</th>
            <th>Customer Name</th>
            <th>Job Type</th>
            <th>Carrier Name</th>
            <th>Sales Executive</th>
            <th>Created Date</th>
            <th>Pending With</th>
            <th>Pending Since</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={`${styles.nw} ${styles.w500}`}>{r.no}</td>
              <td className={styles.w500}>{r.customer}</td>
              <td>
                <span className={styles.chip}>{r.type}</span>
              </td>
              <td>{r.carrier}</td>
              <td>{r.execName}</td>
              <td className={styles.nw}>{r.date}</td>
              <td>
                <span className={styles.chip}>{r.pendingWith}</span>
              </td>
              <td className={styles.nw}>{r.since}</td>
              <td>
                <span className={`${styles.chip} ${styles.statusChip}`} style={{ color: r.fg, background: r.bg }}>
                  {r.status}
                </span>
              </td>
              <td className={styles.act}>
                <button type="button" className={`${styles.btn} ${styles.btnRow} ${styles.btnTeal}`} onClick={() => onView(r)}>
                  View
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {empty && <div className={styles.empty}>No jobs match these filters. Try Reset to see everything.</div>}
    </div>
  </>
);

export default JobsTable;
