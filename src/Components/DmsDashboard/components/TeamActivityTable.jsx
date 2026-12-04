import CommonTable from "../../Commontable/Commontable";
import { RowButton, Strong } from "./tableParts";
import { zebra } from "./tableUtils";
import styles from "../DmsDashboard.module.css";

/**
 * Sales HOD: bookings per Sales Executive, drawn like the Approval dashboard's table.
 * "View Jobs" filters the list to that executive.
 */
const TeamActivityTable = ({ team, onViewJobs }) => {
  const columns = [
    { title: "Sales Executive", dataIndex: "name", key: "name", render: (t) => <Strong text={t} /> },
    { title: "Total Bookings", dataIndex: "total", key: "total" },
    {
      title: "Pending With Me",
      dataIndex: "pending",
      key: "pending",
      render: (n) => <span className={styles.pendingNum}>{n}</span>,
    },
    { title: "Approved", dataIndex: "approved", key: "approved" },
    { title: "Rejected", dataIndex: "rejected", key: "rejected" },
    { title: "Returned to Sales", dataIndex: "returned", key: "returned" },
    { title: "Completed", dataIndex: "completed", key: "completed" },
    { title: "In Draft", dataIndex: "drafts", key: "drafts" },
    {
      title: "Actions",
      key: "actions",
      fixed: "right",
      align: "center",
      render: (_, t) => (
        <RowButton icon="mdi:eye" onClick={() => onViewJobs(t.exec)}>
          View Jobs
        </RowButton>
      ),
    },
  ];

  return (
    <>
      <div className={styles.muted}>
        Bookings raised by each Sales Executive and routed to you (follows Job Type and Period)
      </div>
      <CommonTable
        columns={columns}
        data={team.map((t) => ({ ...t, key: t.exec }))}
        rowClassName={zebra}
        yescomp
        total={team.length}
      />
    </>
  );
};

export default TeamActivityTable;
