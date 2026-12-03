import Select from "./Select";
import styles from "../DmsDashboard.module.css";

/**
 * Page title for the current view, plus the "Dashboard view" switcher.
 * `views` are the views the user may open (API: dms-dashboard/views/). With only one,
 * its name is shown as text - there is nothing to switch to.
 */
const DashboardHeader = ({ roleName, scopeLabel, role, views, onRoleChange }) => (
  <section className={styles.between}>
    <div>
      <h1>{roleName} Dashboard</h1>
      <div className={styles.muted}>{scopeLabel}</div>
    </div>
    {views.length > 1 && (
      <label className={styles.viewLabel}>
        Dashboard view
        <Select
          label="Dashboard view"
          value={role}
          onChange={onRoleChange}
          options={views}
          className={styles.viewSelect}
        />
      </label>
    )}
  </section>
);

export default DashboardHeader;
