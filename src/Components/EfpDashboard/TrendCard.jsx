import { useEffect, useMemo, useRef } from "react";
import { Chart, registerables } from "chart.js";
import dayjs from "../../dayjs-config";
import ChartCard from "./ChartCard";
import { useChartRange, useRemote } from "./hooks";
import { fetchTrends, rangeParams } from "./dashboardApi";
import styles from "./EfpDashboard.module.css";

Chart.register(...registerables);

const COMPLETED_STATUSES = ["approved"];
const REJECTED_STATUSES = [
  "rejected",
  "CS-REJECTED",
  "CNF-REJECTED",
  "CSHOD-REJECTED",
  "ACCOUNTS-REJECTED",
  "REJECTED-CLOSED",
];
const LINES = [
  { key: "created", label: "Created", color: "#6366f1" },
  { key: "completed", label: "Completed", color: "#10b981" },
  { key: "rejected", label: "Rejected", color: "#ef4444", dash: [5, 4] },
];
const GRANULARITY = { day: "Daily", week: "Weekly", month: "Monthly" };

const sum = (counts, keys) => keys.reduce((t, k) => t + (counts?.[k] || 0), 0);

const bucketLabel = (row) => {
  const from = dayjs(row?.bucket_start);
  const to = dayjs(row?.bucket_end);
  if (!from.isValid()) return row?.label ?? "";
  if (!to.isValid() || from.isSame(to, "day")) return from.format("DD MMM");
  return `${from.format("DD MMM")}–${to.format("DD MMM")}`;
};

const LineChart = ({ labels, series, height }) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const chart = new Chart(canvasRef.current, {
      type: "line",
      data: {
        labels,
        datasets: LINES.map(({ key, label, color, dash }) => ({
          label,
          data: series[key],
          borderColor: color,
          backgroundColor: color,
          borderDash: dash,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            position: "bottom",
            labels: { usePointStyle: true, pointStyle: "circle", boxWidth: 8, padding: 14, color: "#374151" },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: "#4b5563", maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } },
          y: { beginAtZero: true, grid: { color: "#eef2f7" }, ticks: { color: "#4b5563", precision: 0 } },
        },
      },
    });
    return () => chart.destroy();
  }, [labels, series]);

  return (
    <div style={{ height, position: "relative" }}>
      <canvas ref={canvasRef} />
    </div>
  );
};

const TrendCard = ({ baseParams, globalRange, refreshKey }) => {
  const [range, setRange] = useChartRange(globalRange);
  const { data } = useRemote(
    fetchTrends,
    baseParams.view ? { ...baseParams, ...rangeParams(range) } : null,
    refreshKey,
  );

  const { labels, series, totals } = useMemo(() => {
    const rows = data?.series || [];
    const s = {
      created: rows.map((r) => r.exports ?? 0),
      completed: rows.map((r) => sum(r.status_counts, COMPLETED_STATUSES)),
      rejected: rows.map((r) => sum(r.status_counts, REJECTED_STATUSES)),
    };
    const add = (arr) => arr.reduce((a, b) => a + b, 0);
    return {
      labels: rows.map(bucketLabel),
      series: s,
      totals: { created: add(s.created), completed: add(s.completed), rejected: add(s.rejected) },
    };
  }, [data]);

  const period =
    data?.start_date && data?.end_date
      ? `${dayjs(data.start_date).format("DD MMM")} – ${dayjs(data.end_date).format("DD MMM YYYY")}`
      : "";

  return (
    <ChartCard
      title={`Export Trends (${GRANULARITY[data?.granularity] || "Daily"})`}
      range={range}
      onRangeChange={setRange}
    >
      {(expanded) => (
        <>
          <p className={styles.chartMeta}>
            {period && <span>{period} · </span>}
            <span style={{ color: "#4f46e5" }}>{totals.created} created</span>
            {" · "}
            <span style={{ color: "#059669" }}>{totals.completed} completed</span>
            {" · "}
            <span style={{ color: "#dc2626" }}>{totals.rejected} rejected</span>
          </p>
          {labels.length ? (
            <LineChart labels={labels} series={series} height={expanded ? 460 : 230} />
          ) : (
            <div className={styles.empty}>No jobs in this period.</div>
          )}
        </>
      )}
    </ChartCard>
  );
};

export default TrendCard;
