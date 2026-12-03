import styles from "../DmsDashboard.module.css";

/** Native select styled like the prototype. options: [{ value, label }] */
const Select = ({ label, value, onChange, options, className = "", style }) => (
  <select
    aria-label={label}
    className={`${styles.ctl} ${className}`}
    style={style}
    value={value}
    onChange={(e) => onChange(e.target.value)}
  >
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

export default Select;
