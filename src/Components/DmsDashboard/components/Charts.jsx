import { CHART_COLORS } from "../dashboardModel";
import styles from "../DmsDashboard.module.css";

/** Created / completed / rejected lines, drawn as plain SVG like the prototype. */
export const TrendChart = ({ trend, height }) => (
  <>
    <div className={styles.small}>
      {trend.range} · <span style={{ color: "#4338ca" }}>{trend.nCreated} created</span> ·{" "}
      <span style={{ color: "#067647" }}>{trend.nCompleted} completed</span> ·{" "}
      <span style={{ color: "#b42318" }}>{trend.nRejected} rejected</span>
    </div>
    <div className={styles.chart}>
      <div className={styles.yax} style={{ height }}>
        <span>{trend.yMax}</span>
        <span>{trend.yMid}</span>
        <span>0</span>
      </div>
      <div className={styles.plot}>
        <svg
          role="img"
          aria-label="Jobs created, completed and rejected over the selected period"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={styles.plotSvg}
          style={{ height }}
        >
          <g stroke="#eef1f4" strokeWidth="1">
            <line x1="0" y1="0" x2="100" y2="0" vectorEffect="non-scaling-stroke" />
            <line x1="0" y1="50" x2="100" y2="50" vectorEffect="non-scaling-stroke" />
            <line x1="0" y1="100" x2="100" y2="100" vectorEffect="non-scaling-stroke" />
          </g>
          <polyline
            points={trend.ptsCreated}
            fill="none"
            stroke={CHART_COLORS.created}
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={trend.ptsCompleted}
            fill="none"
            stroke={CHART_COLORS.completed}
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={trend.ptsRejected}
            fill="none"
            stroke={CHART_COLORS.rejected}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeDasharray="5 3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className={styles.xax}>
          {trend.xLabels.map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
      </div>
    </div>
    <div className={styles.legend}>
      <span>
        <i style={{ background: CHART_COLORS.created }} />
        Created
      </span>
      <span>
        <i style={{ background: CHART_COLORS.completed }} />
        Completed
      </span>
      <span>
        <i style={{ background: CHART_COLORS.rejected }} />
        Rejected
      </span>
    </div>
  </>
);

/** "N jobs, by where they are now" horizontal bars. */
export const StatusBars = ({ status, labelWidth }) => (
  <>
    <div className={styles.small}>{status.total} jobs, by where they are now</div>
    <div className={styles.col} style={{ gap: 8 }}>
      {status.rows.map((g) => (
        <div key={g.label} className={styles.bar}>
          <span className={styles.barName} style={{ flex: `0 0 ${labelWidth}px` }}>
            {g.label}
          </span>
          <span className={styles.barTrack}>
            <i style={{ width: g.width, background: g.color }} />
          </span>
          <b>{g.count}</b>
          <em>{g.pct}</em>
        </div>
      ))}
    </div>
  </>
);

/** Jobs per carrier, busiest first. */
export const CarrierBars = ({ carriers, labelWidth }) =>
  carriers.length ? (
    <div className={styles.col} style={{ gap: 7 }}>
      {carriers.map((k) => (
        <div key={k.name} className={styles.bar}>
          <span className={styles.barName} style={{ flex: `0 0 ${labelWidth}px` }}>
            {k.name}
          </span>
          <span className={styles.barTrack}>
            <i style={{ width: k.width, background: CHART_COLORS.carrier }} />
          </span>
          <b>{k.count}</b>
        </div>
      ))}
    </div>
  ) : (
    <div className={styles.muted}>No jobs in this period.</div>
  );
