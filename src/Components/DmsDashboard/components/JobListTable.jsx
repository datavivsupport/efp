import { Tag } from "antd";
import CommonTable from "../../Commontable/Commontable";
import { JobTypeTag, RowButton, Strong } from "./tableParts";
import { plain, zebra } from "./tableUtils";

/**
 * The job table (dashboardModel jobRow rows), shared by the job list and the Status
 * Distribution details. Paged by the table itself; pass page / pageSize / onPage to keep
 * the page in the caller's state, or leave them out to let the table keep it.
 */
const JobListTable = ({ rows, page = 0, pageSize = 10, onPage, onView }) => {
  // Columns and cell renders as the Approval dashboard's job table (ApprovalDashboard columns),
  // plus Sales Executive and Pending Since.
  const columns = [
    { title: "Export Number", dataIndex: "no", key: "no", render: (t) => <Strong text={t} /> },
    { title: "Customer Name", dataIndex: "customer", key: "customer", render: plain },
    { title: "Job Type", dataIndex: "type", key: "type", render: (t) => <JobTypeTag type={t} /> },
    { title: "Carrier Name", dataIndex: "carrier", key: "carrier", render: plain },
    {
      title: "Job No (AFSYS)",
      dataIndex: "afsys",
      key: "afsys",
      render: (t) => <span style={{ fontStyle: "italic" }}>{t || "-"}</span>,
    },
    { title: "Booking Ref", dataIndex: "bookingRef", key: "bookingRef", render: plain },
    { title: "Carrier Name 2", dataIndex: "carrier2", key: "carrier2", render: plain },
    { title: "Sales Executive", dataIndex: "execName", key: "execName", render: plain },
    { title: "Created Date", dataIndex: "date", key: "date" },
    {
      title: "Pending With",
      dataIndex: "pendingWith",
      key: "pendingWith",
      render: (pw) => <Tag color="blue">{pw || "N/A"}</Tag>,
    },
    { title: "Pending Since", dataIndex: "since", key: "since" },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s, r) => <Tag color={r.statusColor}>{s}</Tag>,
    },
    {
      title: "Actions",
      key: "actions",
      fixed: "right",
      align: "center",
      render: (_, r) => (
        <RowButton icon="mdi:eye" onClick={() => onView(r)}>
          View
        </RowButton>
      ),
    },
  ];

  return (
    <CommonTable
      columns={columns}
      data={rows.map((r) => ({ ...r, key: r.id }))}
      rowClassName={zebra}
      yescomp
      page={page + 1}
      pagesize={pageSize}
      total={rows.length}
      onTableChange={(p) => onPage?.(p.current - 1, p.pageSize)}
    />
  );
};

export default JobListTable;
