import Select from "./Select";
import { ROLE_OPTIONS } from "../dashboardModel";
import styles from "../DmsDashboard.module.css";

/** Page title for the current view, plus the "Dashboard view" switcher. */
const DashboardHeader = ({ roleName, scopeLabel, role, onRoleChange }) => (
  <section className={styles.between}>
    <div>
      <h1>{roleName} Dashboard</h1>
      <div className={styles.muted}>{scopeLabel}</div>
    </div>
    <label className={styles.viewLabel}>
      Dashboard view
      <Select
        label="Dashboard view"
        value={role}
        onChange={onRoleChange}
        options={ROLE_OPTIONS}
        className={styles.viewSelect}
      />
    </label>
  </section>
);

export default DashboardHeader;
