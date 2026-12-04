import JobListTable from "./JobListTable";
import styles from "../DmsDashboard.module.css";

/**
 * Status Distribution expanded: one row per status (jobs, share, average and oldest pending
 * time) - click one to list its jobs below in the job table.
 * details: dashboardModel buildStatusDetails; onPick(label); onView(row).
 */
const StatusDetails = ({ details, onPick, onView }) => (
  <>
    <div>
      <div className={styles.detailTitle}>{details.total} jobs, by where they are now</div>
      <span className={styles.small}>Click a status to see its jobs. Pending time counts open jobs only.</span>
    </div>

    <div className={`${styles.allCarriersTable} ${styles.statusTable}`}>
      <table>
        <thead>
          <tr>
            <th>Status</th>
            <th className={styles.num}>Jobs</th>
            <th className={styles.num}>Share</th>
            <th className={styles.num}>Avg. pending</th>
            <th>Oldest pending</th>
          </tr>
        </thead>
        <tbody>
          {details.rows.map((r) => (
            <tr
              key={r.label}
              className={`${styles.statusRow} ${r.on ? styles.statusRowOn : ""} ${r.count ? "" : styles.statusRowEmpty}`}
              onClick={() => r.count && onPick(r.label)}
              aria-selected={r.on}
            >
              <td className={styles.carrierName}>
                <i className={styles.statusDot} style={{ background: r.color }} />
                {r.label}
              </td>
              <td className={`${styles.num} ${styles.jobs}`}>{r.count}</td>
              <td className={`${styles.num} ${styles.share}`}>{r.share}</td>
              <td className={`${styles.num} ${styles.share}`}>{r.avg}</td>
              <td className={styles.share}>{r.oldest}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    {details.picked ? (
      <>
        <div className={styles.detailTitle}>
          {details.picked.label} <span>· {details.picked.rows.length} jobs</span>
        </div>
        {/* Remounted per status, so its paging starts again at page 1. */}
        <JobListTable key={details.picked.label} rows={details.picked.rows} onView={onView} />
      </>
    ) : (
      <div className={styles.muted}>No jobs in this period.</div>
    )}
  </>
);

export default StatusDetails;
