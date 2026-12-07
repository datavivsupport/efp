import { useEffect, useRef } from "react";
import { Chart, registerables } from "chart.js";
import { CHART_COLORS } from "../dashboardModel";
import styles from "../DmsDashboard.module.css";

Chart.register(...registerables);

/**
 * Draw every chart at 2x (or the screen's ratio, if higher). At the browser's own ratio a
 * canvas goes soft when the page is zoomed out or Windows scaling is 125% / 150%: the
 * browser then stretches a low-resolution bitmap.
 */
const crispRatio = () => Math.max(2, window.devicePixelRatio || 1);

/*
 * Chart text in the page's own font and the app's text colours (src/index.css --dms-ink-2,
 * --dms-label), set per chart so other pages' Chart.js defaults stay as they are.
 */
const INK = "#3f4b58";
const LABEL = "#5a6672";
const GRID = "#eef2f7";
const textFont = (size, weight) => ({ family: getComputedStyle(document.body).fontFamily, size, weight });
const TOOLTIP_FONTS = { titleFont: textFont(12, 600), bodyFont: textFont(12), footerFont: textFont(12, 600) };

/* The trend chart looks like the Approval dashboard's (ApprovalDashboard buildTrendConfig). */
const LINES = [
  { key: "created", label: "Created", color: CHART_COLORS.created },
  { key: "completed", label: "Completed", color: CHART_COLORS.completed },
  { key: "rejected", label: "Rejected", color: CHART_COLORS.rejected },
];

/**
 * expanded: the Approval dashboard's detailed view - bigger points, every date shown (tilted),
 * and no legend on the canvas (TrendDetails draws one, with totals, above the chart).
 */
const trendConfig = (labels, series, expanded) => ({
  type: "line",
  data: {
    labels,
    datasets: LINES.map(({ key, label, color }) => ({
      label,
      data: series[key],
      borderColor: color,
      backgroundColor: color,
      pointBackgroundColor: color,
      pointRadius: expanded ? 4 : 3,
      pointHoverRadius: expanded ? 6 : 5,
      borderWidth: 2,
      tension: 0.4,
      fill: false,
    })),
  },
  options: {
    responsive: true,
    devicePixelRatio: crispRatio(),
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    layout: expanded ? { padding: { left: 12, right: 24, bottom: 12 } } : {},
    plugins: {
      legend: expanded
        ? { display: false }
        : {
            display: true,
            position: "bottom",
            labels: {
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              padding: 16,
              color: INK,
              font: textFont(12, 500),
            },
          },
      tooltip: {
        ...TOOLTIP_FONTS,
        callbacks: {
          title: (items) => items[0]?.label ?? "",
          label: (item) => ` ${item.dataset.label}: ${item.formattedValue}`,
          footer: (items) => {
            const created = items.find((i) => i.dataset.label === "Created");
            return created ? `Total created: ${created.formattedValue}` : "";
          },
        },
      },
    },
    scales: {
      x: {
        grid: { color: GRID },
        ticks: {
          color: INK,
          font: textFont(12, 500),
          maxRotation: expanded ? 45 : 0,
          minRotation: expanded ? 45 : 0,
          autoSkip: !expanded,
        },
      },
      y: {
        beginAtZero: true,
        grid: { color: GRID },
        ticks: { color: INK, font: textFont(12), precision: 0 },
      },
    },
  },
});

const LineChart = ({ labels, series, height, expanded }) => {
  const canvasRef = useRef(null);
  // The model hands over new arrays on every filter or search change: redraw only when the
  // numbers themselves change, so typing in the search box does not replay the animation.
  const dataKey = JSON.stringify([labels, series]);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const chart = new Chart(canvasRef.current, trendConfig(labels, series, expanded));
    return () => chart.destroy();
    // dataKey stands for labels and series (see above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, expanded]);

  return (
    <div style={{ height, position: "relative" }}>
      <canvas ref={canvasRef} role="img" aria-label="Jobs created, completed and rejected over the selected period" />
    </div>
  );
};

/** Created / completed / rejected lines over the chart's own period. */
export const TrendChart = ({ trend, height }) => (
  <>
    <span className={styles.trendMeta}>
      {trend.range}
      {" · "}
      <b style={{ color: CHART_COLORS.created }}>{trend.nCreated} created</b>
      {" · "}
      <b style={{ color: CHART_COLORS.completed }}>{trend.nCompleted} completed</b>
      {" · "}
      <b style={{ color: CHART_COLORS.rejected }}>{trend.nRejected} rejected</b>
    </span>
    <LineChart labels={trend.labels} series={trend.series} height={height} />
  </>
);

const TREND_POINT_WIDTH = 90;

/**
 * Export Trends expanded: the Approval dashboard's "Export Trends — Detailed Data" - period
 * summary, legend with totals, a chart that scrolls sideways as buckets grow, and every
 * bucket's figures in a table.
 */
export const TrendDetails = ({ trend }) => {
  const totals = { created: trend.nCreated, completed: trend.nCompleted, rejected: trend.nRejected };
  return (
    <>
      <div>
        <div className={styles.detailTitle}>
          {trend.unit} view
          {trend.labels.length > 0 && <span> · {trend.labels.length} data points</span>}
        </div>
        <span className={styles.small}>{trend.range}</span>
      </div>

      {/* Legend lives outside the scroll area so it stays visible */}
      <div className={styles.detailLegend}>
        {LINES.map(({ key, label, color }) => (
          <span key={key}>
            <i style={{ background: color }} />
            {label}
            <b style={{ color }}>{totals[key]}</b>
          </span>
        ))}
      </div>

      {/* Scrolls horizontally once the buckets outgrow the width */}
      <div className={styles.detailPlot}>
        <div style={{ minWidth: Math.max(640, trend.labels.length * TREND_POINT_WIDTH) }}>
          <LineChart labels={trend.labels} series={trend.series} height={400} expanded />
        </div>
      </div>

      {/* Complete dataset, scrolls vertically with a sticky header */}
      <div className={styles.detailTable}>
        <table>
          <thead>
            <tr>
              <th>Period</th>
              <th>Date range</th>
              <th className={styles.num}>Created</th>
              <th className={styles.num}>Completed</th>
              <th className={styles.num}>Rejected</th>
            </tr>
          </thead>
          <tbody>
            {trend.rows.map((row) => (
              <tr key={row.label}>
                <td className={styles.strong}>{row.label}</td>
                <td className={styles.dim}>{row.range}</td>
                <td className={styles.num} style={{ color: CHART_COLORS.created }}>{row.created}</td>
                <td className={styles.num} style={{ color: CHART_COLORS.completed }}>{row.completed}</td>
                <td className={styles.num} style={{ color: CHART_COLORS.rejected }}>{row.rejected}</td>
              </tr>
            ))}
            {trend.rows.length === 0 && (
              <tr>
                <td colSpan={5} className={styles.noData}>No export data for the selected period.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
};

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

const CARRIER_ROW_HEIGHT = 34;

/**
 * "View All" for Top Carriers: every carrier as a scrollable horizontal bar chart, with the
 * exact figures in a table below - as on the Approval dashboard's "All Carriers".
 */
export const AllCarriers = ({ carriers }) => {
  const canvasRef = useRef(null);
  // As in LineChart: redraw only when the figures change, not on every filter keystroke.
  const dataKey = JSON.stringify(carriers.map((c) => [c.name, c.count, c.share]));
  const totalJobs = carriers.reduce((t, c) => t + c.count, 0);

  useEffect(() => {
    if (!canvasRef.current || !carriers.length) return undefined;
    const chart = new Chart(canvasRef.current, {
      type: "bar",
      data: {
        labels: carriers.map((c) => c.name),
        datasets: [
          {
            label: "Jobs",
            data: carriers.map((c) => c.count),
            backgroundColor: CHART_COLORS.carrier,
            borderRadius: 4,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        devicePixelRatio: crispRatio(),
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            ...TOOLTIP_FONTS,
            callbacks: {
              title: (items) => items[0]?.label ?? "",
              label: (item) => ` ${item.formattedValue} jobs · ${carriers[item.dataIndex]?.share ?? 0}% of total`,
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            title: { display: true, text: "Jobs", color: LABEL, font: textFont(12, 600) },
            grid: { color: GRID },
            ticks: { color: INK, font: textFont(12), precision: 0 },
          },
          y: {
            title: { display: true, text: "Carrier", color: LABEL, font: textFont(12, 600) },
            grid: { display: false },
            ticks: { color: INK, font: textFont(12), autoSkip: false },
          },
        },
      },
    });
    return () => chart.destroy();
    // dataKey stands for carriers (see above).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey]);

  if (!carriers.length) return <div className={styles.muted}>No jobs in this period.</div>;

  return (
    <>
      <div>
        <div className={styles.allCarriersCount}>Showing {carriers.length} carriers</div>
        <span className={styles.small}>{totalJobs} jobs in the selected period</span>
      </div>

      {/* Scrolls vertically as carriers grow, horizontally on narrow screens */}
      <div className={styles.allCarriersPlot}>
        <div style={{ height: Math.max(320, carriers.length * CARRIER_ROW_HEIGHT), minWidth: 720 }}>
          <canvas ref={canvasRef} role="img" aria-label="Jobs per carrier, busiest first" />
        </div>
      </div>

      <div className={styles.allCarriersTable}>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Carrier</th>
              <th className={styles.num}>Jobs</th>
              <th className={styles.num}>Share</th>
            </tr>
          </thead>
          <tbody>
            {carriers.map((c, i) => (
              <tr key={c.name}>
                <td className={styles.rank}>{i + 1}</td>
                <td className={styles.carrierName}>{c.name}</td>
                <td className={`${styles.num} ${styles.jobs}`}>{c.count}</td>
                <td className={`${styles.num} ${styles.share}`}>{c.share}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};
