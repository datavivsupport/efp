import sampleData from "./data/sampleJobs.json";

/**
 * Jobs for the DMS dashboard.
 *
 * Today this returns the client prototype's sample data from data/sampleJobs.json.
 * When the backend endpoint is ready, replace the body with the API call, e.g.
 *
 *   const res = await apiClient.get("/liner/sales-input/dashboard/jobs-all/");
 *   return { asOf: dayjs().format("YYYY-MM-DD"), jobs: res.data.data };
 *
 * and delete the data/ folder. Each job must keep the fields used in
 * normalizeJobs() (dashboardModel.js).
 *
 * asOf is the "today" the sample data was made for (25-11-2026), so the date
 * filters show the same jobs as the prototype.
 */
export const fetchDashboardJobs = async () => ({
  asOf: sampleData.as_of,
  jobs: sampleData.jobs,
});
