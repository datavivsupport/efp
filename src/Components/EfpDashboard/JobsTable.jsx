import { useState } from "react";
import { message, Modal } from "antd";
import dayjs from "../../dayjs-config";
import { resolveApprovalRoute } from "../Approval/utils/resolveApprovalRoute";
import { deleteDraft, fetchJobs } from "./dashboardApi";
import { useRemote } from "./hooks";
import styles from "./EfpDashboard.module.css";

const PAGE_SIZE = 10;

const pendingSinceText = (stamp) => {
  if (!stamp) return "—";
  const days = Math.max(0, dayjs().diff(dayjs(stamp), "day"));
  return `${days} ${days === 1 ? "day" : "days"}`;
};

const formatDate = (value) => (value ? dayjs(value).format("DD-MM-YYYY") : "—");

const openJob = (record, user, isDraft) => {
  let path = null;
  if (!isDraft) path = resolveApprovalRoute(record, user);
  if (!path) path = isDraft ? `/sales-input?id=${record.id}` : `/approval?id=${record.id}`;
  window.open(`${window.location.origin}${path}`, "_blank", "noopener,noreferrer");
};

const JobsTable = ({ params, tabs = [], tab, onTabChange, card, cardLabel, onClearCard, user, refreshKey, onChanged }) => {
  const isDrafts = tab === "drafts";
  const listKey = JSON.stringify([params, tab, isDrafts ? null : card]);

  // The page belongs to one filter/tab/card combination: any change starts at page 1.
  const [paging, setPaging] = useState({ key: listKey, page: 1 });
  const page = paging.key === listKey ? paging.page : 1;
  const setPage = (next) => setPaging({ key: listKey, page: next });

  const query = params.view ? { ...params, tab, page, page_size: PAGE_SIZE } : null;
  if (query && card && !isDrafts) query.card = card;
  const { data, loading } = useRemote(fetchJobs, query, refreshKey);
  const rows = data?.results || [];
  const count = data?.count || 0;

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const first = count ? (page - 1) * PAGE_SIZE + 1 : 0;
  const last = Math.min(page * PAGE_SIZE, count);

  const confirmDelete = (record) =>
    Modal.confirm({
      title: "Delete Draft",
      content: "Are you sure you want to delete this draft? This action cannot be undone.",
      okText: "Delete",
      okType: "danger",
      onOk: async () => {
        try {
          await deleteDraft(record.id);
          message.success("Draft deleted");
          onChanged();
        } catch {
          message.error("Failed to delete draft");
        }
      },
    });

  return (
    <section className={`${styles.card} ${styles.tableCard}`}>
      <div className={styles.tabs} role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`${styles.tab} ${tab === t.key ? styles.tabActive : ""}`}
            onClick={() => onTabChange(t.key)}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      <div className={styles.tableToolbar}>
        <div>
          {card && !isDrafts && (
            <span className={styles.filterChip}>
              Showing: {cardLabel}
              <button type="button" onClick={onClearCard} aria-label="Clear card filter">×</button>
            </span>
          )}
        </div>
        <div className={styles.pager}>
          <span>
            Showing {first}–{last} of {count} · Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className={styles.pagerButton}
            disabled={page <= 1 || loading}
            onClick={() => setPage(page - 1)}
            aria-label="Previous page"
          >
            ‹
          </button>
          <button
            type="button"
            className={styles.pagerButton}
            disabled={page >= totalPages || loading}
            onClick={() => setPage(page + 1)}
            aria-label="Next page"
          >
            ›
          </button>
        </div>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Export Number</th>
              <th>Customer Name</th>
              <th>Job Type</th>
              <th>Carrier Name</th>
              <th>Sales Executive</th>
              <th>Created Date</th>
              <th>Pending With</th>
              <th>Pending Since</th>
              <th>Status</th>
              <th className={styles.actionsCol}>Actions</th>
            </tr>
          </thead>
          <tbody className={loading ? styles.loadingRows : ""}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={styles.strong}>{r.export_number || "Draft"}</td>
                <td className={styles.strong}>{r.customer_name || "—"}</td>
                <td><span className={styles.typePill}>{r.job_type || "—"}</span></td>
                <td>{r.carrier_name || "—"}</td>
                <td>{r.created_by_name || "—"}</td>
                <td>{formatDate(r.export_created_date || r.created_at)}</td>
                <td><span className={styles.pendingPill}>{r.pending_with || "—"}</span></td>
                <td>{pendingSinceText(r.pending_since)}</td>
                <td>
                  <span className={`${styles.statusPill} ${styles[`tone_${r.status_tone}`] || ""}`}>
                    {r.status_label}
                  </span>
                </td>
                <td className={styles.actionsCol}>
                  <div className={styles.actions}>
                    <button type="button" className={styles.viewButton} onClick={() => openJob(r, user, isDrafts)}>
                      View
                    </button>
                    {isDrafts && (
                      <button type="button" className={styles.deleteButton} onClick={() => confirmDelete(r)}>
                        Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={10} className={styles.emptyCell}>
                  {loading ? "Loading…" : "No jobs found."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default JobsTable;
