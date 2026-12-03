import styles from "../DmsDashboard.module.css";

/** Sales Executive's own drafts (saved, not submitted). */
const DraftsTable = ({ drafts, onContinue, onDelete }) => (
  <>
    <div className={styles.muted}>Saved but not submitted. Only you can see these.</div>
    <div className={styles.scroll}>
      <table className={styles.table} style={{ minWidth: 1000 }}>
        <thead>
          <tr>
            <th>Draft No</th>
            <th>Customer Name</th>
            <th>Job Type</th>
            <th>Carrier Name</th>
            <th>POL</th>
            <th>FPOD</th>
            <th>Containers</th>
            <th>Created On</th>
            <th>Last Saved</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {drafts.map((d) => (
            <tr key={d.id}>
              <td className={`${styles.nw} ${styles.w600}`}>{d.no}</td>
              <td className={styles.nw}>{d.customer}</td>
              <td className={styles.nw}>{d.type}</td>
              <td className={styles.nw}>{d.carrier}</td>
              <td className={styles.nw}>{d.pol}</td>
              <td className={styles.nw}>{d.fpod}</td>
              <td className={styles.nw}>{d.cont}</td>
              <td className={styles.nw}>{d.date}</td>
              <td className={styles.nw}>{d.saved}</td>
              <td className={styles.act}>
                <div className={styles.rowActions}>
                  <button type="button" className={`${styles.btn} ${styles.btnRow} ${styles.btnTeal}`} onClick={() => onContinue(d)}>
                    Continue
                  </button>
                  <button type="button" className={`${styles.btn} ${styles.btnRow} ${styles.btnDanger}`} onClick={() => onDelete(d)}>
                    Delete
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {drafts.length === 0 && <div className={styles.empty}>No drafts for these filters.</div>}
    </div>
  </>
);

export default DraftsTable;
