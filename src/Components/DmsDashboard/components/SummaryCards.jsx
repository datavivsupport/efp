import styles from "../DmsDashboard.module.css";

/** KPI cards. Clicking one filters the job list; a card with sub-counts shows them on hover. */
const SummaryCards = ({ cards, onPick }) => (
  <section className={styles.cards} aria-label="Summary cards">
    {cards.map((c) => (
      <button
        key={c.id}
        type="button"
        className={`${styles.card} ${c.on ? styles.cardOn : ""}`}
        style={{ "--c": c.color }}
        aria-pressed={c.on}
        onClick={() => onPick(c)}
      >
        <span className={styles.cardLabel}>{c.label}</span>
        <span className={styles.cardNum}>{c.count}</span>
        <span className={styles.cardHint}>{c.hint}</span>
        {c.tips.length > 0 && (
          <span className={styles.tip} role="tooltip">
            {c.tips.map((t) => (
              <span key={t.label} className={styles.tipRow}>
                <span>{t.label}</span>
                <b>{t.count}</b>
              </span>
            ))}
            <small>Click the card to see these jobs</small>
          </span>
        )}
      </button>
    ))}
  </section>
);

export default SummaryCards;
