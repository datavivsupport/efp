import apiClient from "../../api/apiclient";
import dayjs from "../../dayjs-config";

const BASE = "/liner/sales-input";
const unwrap = (res) => res?.data?.data;

export const fetchViews = () => apiClient.get(`${BASE}/dashboard/views/`).then(unwrap);
export const fetchSummary = (params) =>
  apiClient.get(`${BASE}/dashboard/summary/`, { params }).then(unwrap);
export const fetchJobs = (params) =>
  apiClient.get(`${BASE}/dashboard/jobs/`, { params }).then(unwrap);
export const fetchTrends = (params) =>
  apiClient.get(`${BASE}/export-trends/`, { params }).then(unwrap);
export const fetchCarriers = (params) =>
  apiClient.get(`${BASE}/top-carriers/`, { params }).then(unwrap);
export const deleteDraft = (id) => apiClient.delete(`${BASE}/${id}/`);

export const RANGE_OPTIONS = [
  { value: "7d", label: "Last 7 Days" },
  { value: "1m", label: "Last 1 Month" },
  { value: "3m", label: "Last 3 Months" },
  { value: "6m", label: "Last 6 Months" },
  { value: "1y", label: "Last 1 Year" },
  { value: "all", label: "All Time" },
];

export const DEFAULT_RANGE = "1m";

/** created_at_gte / created_at_lte for a range key; "all" sends nothing. */
export const rangeParams = (key) => {
  const today = dayjs();
  const from = {
    "7d": today.subtract(6, "day"),
    "1m": today.subtract(1, "month").add(1, "day"),
    "3m": today.subtract(3, "month").add(1, "day"),
    "6m": today.subtract(6, "month").add(1, "day"),
    "1y": today.subtract(1, "year").add(1, "day"),
  }[key];
  if (!from) return {};
  return {
    created_at_gte: from.format("YYYY-MM-DD"),
    created_at_lte: today.format("YYYY-MM-DD"),
  };
};

export const JOB_TYPE_OPTIONS = [
  { value: "", label: "All Job Types" },
  { value: "LINER", label: "Liner" },
  { value: "FORWARDING", label: "Forwarding" },
  { value: "CROSS TRADE", label: "Cross Trade" },
  { value: "OTHERS", label: "Others" },
];

/** Search text is only sent from 3 characters, the same rule as the backend. */
export const MIN_SEARCH = 3;

export const TONES = {
  blue: "#3b82f6",
  orange: "#f59e0b",
  green: "#10b981",
  red: "#ef4444",
  purple: "#8b5cf6",
  teal: "#14a3b8",
  grey: "#94a3b8",
};
