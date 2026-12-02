import ChartCard from "./ChartCard";
import { useChartRange, useRemote } from "./hooks";
import { fetchSummary, rangeParams, TONES } from "./dashboardApi";
import styles from "./EfpDashboard.module.css";

/**
 * "N jobs, by where they are now". On the page's own date range it reuses the page
 * summary; with its own range it asks dashboard/summary for that range.
 */
const StatusDistribution = ({ baseParams, globalRange, pageSummary, refreshKey }) => {
  const [range, setRange] = useChartRange(globalRange);
  const usesPage = range === globalRange;
  const { data: ownSummary } = useRemote(
    fetchSummary,
    usesPage || !baseParams.view ? null : { ...baseParams, ...rangeParams(range) },
    refreshKey,
  );

  const summary = usesPage ? pageSummary : ownSummary;
  const rows = summary?.distribution || [];
  const total = summary?.total ?? 0;

  return (
    <ChartCard title="Status Distribution" range={range} onRangeChange={setRange}>
      {(expanded) => (
        <>
          <p className={styles.chartMeta}>{total} jobs, by where they are now</p>
          <ul className={`${styles.barList} ${expanded ? styles.barListLarge : ""}`}>
            {rows.map((row) => (
              <li key={row.key} className={styles.barRow}>
                <span className={styles.barName}>{row.label}</span>
                <span className={styles.barTrack}>
                  <span
                    className={styles.barFill}
                    style={{ width: `${row.percent}%`, background: TONES[row.tone] || TONES.grey }}
                  />
                </span>
                <span className={styles.barCount}>{row.count}</span>
                <span className={styles.barPercent}>{row.percent}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </ChartCard>
  );
};

export default StatusDistribution;
