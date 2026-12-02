import { useState } from "react";
import { Modal } from "antd";
import { Icon } from "@iconify/react";
import RangeSelect from "./RangeSelect";
import styles from "./EfpDashboard.module.css";

/**
 * White card with a title, its own date range and an expand button. `children` is a
 * render function (expanded) => content, so the modal can draw a larger version.
 */
const ChartCard = ({ title, note, range, onRangeChange, extraAction, children, className = "" }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className={`${styles.card} ${styles.chartCard} ${className}`}>
      <header className={styles.chartHeader}>
        <h2 className={styles.chartTitle}>
          {title}
          {note && <span className={styles.chartNote}>{note}</span>}
        </h2>
        <div className={styles.chartControls}>
          <RangeSelect value={range} onChange={onRangeChange} className={styles.selectSmall} />
          {extraAction || (
            <button
              type="button"
              className={styles.iconButton}
              onClick={() => setExpanded(true)}
              aria-label={`Expand ${title}`}
              title="Expand"
            >
              <Icon icon="mdi:arrow-expand" width={16} />
            </button>
          )}
        </div>
      </header>
      <div className={styles.chartBody}>{children(false)}</div>

      <Modal
        open={expanded}
        onCancel={() => setExpanded(false)}
        footer={null}
        width="min(1100px, 94vw)"
        centered
        destroyOnHidden
        title={title}
      >
        <div className={styles.modalBody}>{expanded && children(true)}</div>
      </Modal>
    </section>
  );
};

export default ChartCard;
