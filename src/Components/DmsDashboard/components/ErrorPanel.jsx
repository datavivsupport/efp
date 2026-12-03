import styles from "../DmsDashboard.module.css";

/** One failure, explained once, in place - with Retry when trying again can help. */
const ErrorPanel = ({ error, onRetry }) => (
  <div
    className={styles.empty}
    role="alert"
    style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}
  >
    <div className={styles.w600}>{error.title}</div>
    <div className={styles.muted}>{error.text}</div>
    {error.retry && onRetry && (
      <button type="button" className={styles.btn} onClick={onRetry}>
        Retry
      </button>
    )}
  </div>
);

export default ErrorPanel;
