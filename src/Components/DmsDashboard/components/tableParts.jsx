import { Button, Tag } from "antd";
import { Icon } from "@iconify/react";

/*
 * Cells shared by the dashboard's tables, matching the Approval dashboard's job table
 * (ApprovalDashboard columns, drawn by Commontable). Plain helpers are in tableUtils.js.
 */

export const Strong = ({ text }) => <span style={{ fontWeight: 600, color: "var(--dms-ink, #1f2a37)" }}>{text || "-"}</span>;

export const JobTypeTag = ({ type }) => (
  <Tag color={type === "OTHERS" ? "orange" : type === "LINER" ? "cyan" : "blue"}>{type || "N/A"}</Tag>
);

/** A small primary button with a leading icon, as the Approval dashboard's "View". */
export const RowButton = ({ icon, children, ...props }) => (
  <Button type="primary" size="small" icon={<Icon icon={icon} />} {...props}>
    {children}
  </Button>
);
