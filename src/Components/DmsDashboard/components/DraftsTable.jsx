import CommonTable from "../../Commontable/Commontable";
import { JobTypeTag, RowButton, Strong } from "./tableParts";
import { plain, zebra } from "./tableUtils";
import styles from "../DmsDashboard.module.css";

/** Sales Executive's own drafts (saved, not submitted), drawn like the Approval dashboard's table. */
const DraftsTable = ({ drafts, onContinue, onDelete }) => {
  const columns = [
    { title: "Draft No", dataIndex: "no", key: "no", render: (t) => <Strong text={t} /> },
    { title: "Customer Name", dataIndex: "customer", key: "customer", render: plain },
    { title: "Job Type", dataIndex: "type", key: "type", render: (t) => <JobTypeTag type={t} /> },
    { title: "Carrier Name", dataIndex: "carrier", key: "carrier", render: plain },
    { title: "POL", dataIndex: "pol", key: "pol", render: plain },
    { title: "FPOD", dataIndex: "fpod", key: "fpod", render: plain },
    { title: "Containers", dataIndex: "cont", key: "cont", render: plain },
    { title: "Created On", dataIndex: "date", key: "date" },
    { title: "Last Saved", dataIndex: "saved", key: "saved" },
    {
      title: "Actions",
      key: "actions",
      fixed: "right",
      align: "center",
      render: (_, d) => (
        <div className={styles.rowActions}>
          <RowButton icon="mdi:pencil" onClick={() => onContinue(d)}>
            Continue
          </RowButton>
          <RowButton icon="mdi:delete" danger onClick={() => onDelete(d)}>
            Delete
          </RowButton>
        </div>
      ),
    },
  ];

  return (
    <>
      <div className={styles.muted}>Saved but not submitted. Only you can see these.</div>
      <CommonTable
        columns={columns}
        data={drafts.map((d) => ({ ...d, key: d.id }))}
        rowClassName={zebra}
        yescomp
        total={drafts.length}
      />
    </>
  );
};

export default DraftsTable;
