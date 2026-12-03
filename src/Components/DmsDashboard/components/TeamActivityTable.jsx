import styles from "../DmsDashboard.module.css";

/** Sales HOD: bookings per Sales Executive. "View Jobs" filters the list to that executive. */
const TeamActivityTable = ({ team, onViewJobs }) => (
  <>
    <div className={styles.muted}>
      Bookings raised by each Sales Executive and routed to you (follows Job Type and Period)
    </div>
    <div className={styles.scroll}>
      <table className={styles.table} style={{ minWidth: 760 }}>
        <thead>
          <tr>
            <th>Sales Executive</th>
            <th>Total Bookings</th>
            <th>Pending With Me</th>
            <th>Approved</th>
            <th>Rejected</th>
            <th>Returned to Sales</th>
            <th>Completed</th>
            <th>In Draft</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {team.map((t) => (
            <tr key={t.exec}>
              <td className={styles.w600}>{t.name}</td>
              <td>{t.total}</td>
              <td className={styles.pendingNum}>{t.pending}</td>
              <td>{t.approved}</td>
              <td>{t.rejected}</td>
              <td>{t.returned}</td>
              <td>{t.completed}</td>
              <td>{t.drafts}</td>
              <td className={styles.act}>
                <button type="button" className={`${styles.btn} ${styles.btnRow} ${styles.btnTeal}`} onClick={() => onViewJobs(t.exec)}>
                  View Jobs
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>
);

export default TeamActivityTable;
