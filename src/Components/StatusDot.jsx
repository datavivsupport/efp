 
const StatusDot = ({ onLeave }) => (
  <span
    aria-hidden="true"
    style={{
      display: "inline-block",
      width: 8,
      height: 8,
      borderRadius: "50%",
      flex: "none",
      background: onLeave ? "#ff4d4f" : "#52c41a",
    }}
  />
);
 
export const renderUserOption = ({ data }) => (
  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
    <StatusDot onLeave={data.isOnLeave} />
    <span style={{ flex: 1, minWidth: 0 }}>{data.label}</span>
    {data.isOnLeave && (
      <span style={{ color: "#ff4d4f", fontSize: 12, flex: "none" }}>On leave</span>
    )}
  </span>
);

 
export const renderUserLabel = (options) => ({ label, value }) => {
  // Match loosely: the API returns cs_hod as a string while option values may be numeric ids.
  const matched = (options || []).find((o) => String(o.value) === String(value));
  return (
    // className: hidden while the user types a search (see index.css) so it doesn't overlap the typed text
    <span className="user-select-label" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <StatusDot onLeave={matched?.isOnLeave} />
      {label ?? matched?.label ?? value}
    </span>
  );
};

 
export const userOptionLabel = (user) => {
  const name = `${user?.first_name || ""} ${user?.last_name || ""}`.trim();
  const email = user?.email || "";
  if (name && email) return `${name} | (${email})`;
  return name || email;
};

// Sales HOD / CS HOD pickers: only active users are offered (the admin panel's delete /
// deactivate sets is_active false). The job's already-chosen HOD, if since deactivated,
// stays listed - disabled and marked "(Inactive)" - so the field still shows the name
// instead of a bare id, and nobody can pick that user again.
export const activeUserOptions = (users, toOption, currentValue) => {
  const current = currentValue == null ? "" : String(currentValue);
  return (users || []).flatMap((user) => {
    const option = toOption(user);
    if (user?.is_active !== false) return [option];
    if (current && String(option.value) === current) {
      return [{ ...option, label: `${option.label} (Inactive)`, disabled: true }];
    }
    return [];
  });
};

export default StatusDot;
