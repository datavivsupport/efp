import { useEffect, useState } from "react";
import { Navigate, useParams, useNavigate } from "react-router";
import { useSelector } from "react-redux";
import { Spin, Result, Button } from "antd";
import apiClient from "../../api/apiclient";
import { computeUserRoles } from "./utils/roleUtils";
import { APPROVAL_ROUTE_CONFIG, viewOnlyReason } from "./approvalRouteConfig";
import ViewOnlyPage from "./ViewOnlyPage";
import { isCsHodOnly } from "../../utils/efpAccess";

const CS_TEAM_PAGES = ["cs-update", "cs-documents"];


const ProtectedApprovalRoute = ({ routeKey, children }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useSelector((state) => state.auth.user);

  const [status, setStatus] = useState("loading"); // "loading" | "allowed" | "view-only" | "denied"
  const [reason, setReason] = useState("");
  const [jobData, setJobData] = useState(null);

  // A CS HOD without the CS Team role works on the CS HOD page, also when a link names a CS Team page.
  const toCsHodPage = CS_TEAM_PAGES.includes(routeKey) && isCsHodOnly(user);

  useEffect(() => {
    const verify = async () => {
      try {
        const res = await apiClient.get(`/liner/sales-input/${id}/`);
        if (res.data.status !== "success") {
          setStatus("denied");
          return;
        }

        const job = res.data.data;
        setJobData(job);

        const config = APPROVAL_ROUTE_CONFIG[routeKey];
        if (!config) {
          setStatus("denied");
          return;
        }

        const roles = computeUserRoles(user);
        const currentStage = String(job?.current_stage || "1");

        const stageOk = config.allowedStages.includes(currentStage);
        const roleOk  = roles.isAdmin || config.check({ user, jobData: job, roles });

        if (stageOk && roleOk) {
          setStatus("allowed");
          return;
        }
        // Not this page's step (wrong role, or the job has moved on - e.g. a Sales HOD opening a
        // job they already approved): open it view-only rather than "Not Authorized".
        const viewOnly = viewOnlyReason({ routeKey, user, jobData: job, roles });
        setReason(viewOnly || "");
        setStatus(viewOnly ? "view-only" : "denied");
      } catch {
        setStatus("denied");
      }
    };

    if (id && user && !toCsHodPage) verify();
  }, [id, user, routeKey, toCsHodPage]);

  if (toCsHodPage) return <Navigate to={`/approval/${id}/cs-hod-approval`} replace />;

  if (status === "loading") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "80vh" }}>
        <Spin size="large" />
      </div>
    );
  }

  if (status === "denied") {
    return (
      <Result
        status="403"
        title="Not Authorized"
        subTitle="You don't have access to this step, or it is not active for this job."
        extra={
          <Button type="primary" onClick={() => navigate("/")}>
            Back to Dashboard
          </Button>
        }
      />
    );
  }

  if (status === "view-only") {
    return <ViewOnlyPage reason={reason}>{children({ jobData, user })}</ViewOnlyPage>;
  }

  // Pass jobData down so pages don't need to re-fetch
  return children({ jobData, user });
};

export default ProtectedApprovalRoute;
