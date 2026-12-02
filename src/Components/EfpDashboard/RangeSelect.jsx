import { RANGE_OPTIONS } from "./dashboardApi";
import styles from "./EfpDashboard.module.css";

const RangeSelect = ({ value, onChange, className = "", ariaLabel = "Date range" }) => (
  <select
    className={`${styles.select} ${className}`}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    aria-label={ariaLabel}
  >
    {RANGE_OPTIONS.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

export default RangeSelect;
