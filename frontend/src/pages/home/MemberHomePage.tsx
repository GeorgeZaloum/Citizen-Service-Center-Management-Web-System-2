import AssignmentIndRounded from "@mui/icons-material/AssignmentIndOutlined";
import AssignmentRounded from "@mui/icons-material/AssignmentOutlined";
import InventoryRounded from "@mui/icons-material/InventoryOutlined";
import KeyRounded from "@mui/icons-material/KeyOutlined";
import MoveToInboxRounded from "@mui/icons-material/MoveToInboxOutlined";
import PersonRounded from "@mui/icons-material/PersonOutlined";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongOutlined";
import ReportProblemRounded from "@mui/icons-material/ReportProblemOutlined";
import StorefrontRounded from "@mui/icons-material/StorefrontOutlined";
import TaskAltRounded from "@mui/icons-material/TaskAltOutlined";
import TravelExploreRounded from "@mui/icons-material/TravelExploreOutlined";
import UploadFileRounded from "@mui/icons-material/UploadFileOutlined";
import Box from "@mui/material/Box";
import Grid from "@mui/material/Grid2";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import { LinkCard } from "@/components/common/LinkCard";
import { StatCard } from "@/components/common/StatCard";
import { WelcomeBanner } from "@/components/common/WelcomeBanner";
import { useCurrentUser } from "@/features/auth";
import { useMyComplaints } from "@/features/feedback/hooks";
import { useMyRequests } from "@/features/my-requests/hooks";
import { useRequests } from "@/features/requests/hooks";
import { tx } from "@/lib/data-text";

/** Home of the Citizen and the Employee: real counts read from the API, and the main shortcuts. */
export default function MemberHomePage() {
  const { t } = useTranslation("ui");
  const { t: tc } = useTranslation();
  const user = useCurrentUser();
  if (!user) return null;
  const citizen = user.role === "CITIZEN";

  return (
    <>
      <WelcomeBanner
        body={citizen ? t("home.citizenBody") : t("home.employeeBody", { department: tx(user.department) })}
      />
      {citizen ? <CitizenStats /> : <EmployeeStats />}
      <Grid container spacing={2} sx={{ mt: 0.5 }}>
        {/* On a phone the citizen's bottom bar already holds these shortcuts: not twice. */}
        <Grid size={{ xs: 12, md: 7 }} sx={{ display: citizen ? { xs: "none", md: "block" } : undefined }}>
          <Typography variant="subtitle1" component="h2" sx={{ mb: 1.5 }}>
            {t("home.quickActions")}
          </Typography>
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
            {citizen ? (
              <>
                <LinkCard to="/services" icon={<StorefrontRounded />} title={t("home.links.catalog")} />
                <LinkCard
                  to="/citizen/requests"
                  icon={<ReceiptLongRounded />}
                  title={t("home.links.myRequests")}
                />
                <LinkCard to="/citizen/track" icon={<TravelExploreRounded />} title={t("home.links.track")} />
                <LinkCard
                  to="/citizen/complaints"
                  icon={<ReportProblemRounded />}
                  title={t("home.links.complaints")}
                />
              </>
            ) : (
              <>
                <LinkCard
                  to="/employee/requests"
                  icon={<AssignmentRounded />}
                  title={t("home.links.departmentRequests")}
                />
                <LinkCard
                  to="/employee/archive"
                  icon={<InventoryRounded />}
                  title={t("home.links.archive")}
                />
              </>
            )}
          </Box>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Typography variant="subtitle1" component="h2" sx={{ mb: 1.5 }}>
            {t("home.myAccount")}
          </Typography>
          <Box sx={{ display: "grid", gap: 1.5 }}>
            <LinkCard to="/account/profile" icon={<PersonRounded />} title={tc("nav.profile")} />
            <LinkCard to="/account/password" icon={<KeyRounded />} title={t("account.passwordTitle")} />
          </Box>
        </Grid>
      </Grid>
    </>
  );
}

function CitizenStats() {
  const { t } = useTranslation("ui");
  const all = useMyRequests({ page_size: 1 });
  const inProgress = useMyRequests({ status: "IN_PROGRESS", page_size: 1 });
  const completed = useMyRequests({ status: "COMPLETED", page_size: 1 });
  const complaints = useMyComplaints({ page_size: 1 });
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 6 }}>
        <StatCard
          size="feature"
          label={t("home.stats.myRequests")}
          value={all.data?.pagination.total_items}
          icon={<ReceiptLongRounded />}
          to="/citizen/requests"
        />
      </Grid>
      <Grid size={{ xs: 6 }}>
        <StatCard
          size="feature"
          label={t("home.stats.myOpenRequests")}
          value={inProgress.data?.pagination.total_items}
          icon={<AssignmentRounded />}
          tone="gold"
          to="/citizen/requests?status=IN_PROGRESS"
        />
      </Grid>
      <Grid size={{ xs: 6 }}>
        <StatCard
          size="compact"
          label={t("home.stats.myCompleted")}
          value={completed.data?.pagination.total_items}
          icon={<TaskAltRounded />}
          to="/citizen/requests?status=COMPLETED"
        />
      </Grid>
      <Grid size={{ xs: 6 }}>
        <StatCard
          size="compact"
          label={t("home.stats.myComplaints")}
          value={complaints.data?.pagination.total_items}
          icon={<ReportProblemRounded />}
          tone="error"
          to="/citizen/complaints"
        />
      </Grid>
    </Grid>
  );
}

function EmployeeStats() {
  const { t } = useTranslation("ui");
  const held = useRequests({ assigned_to_me: true, status: "IN_PROGRESS", page_size: 1 });
  const awaiting = useRequests({ assigned_to_me: true, status: "AWAITING_DOCUMENTS", page_size: 1 });
  const unassigned = useRequests({ unassigned: true, status: "NEW", page_size: 1 });
  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 6 }}>
        <StatCard
          size="feature"
          label={t("home.stats.heldByMe")}
          value={held.data?.pagination.total_items}
          icon={<AssignmentIndRounded />}
          to="/employee/requests?mine=1&status=IN_PROGRESS"
        />
      </Grid>
      <Grid size={{ xs: 6, md: 3 }}>
        <StatCard
          size="compact"
          label={t("home.stats.awaitingDocuments")}
          value={awaiting.data?.pagination.total_items}
          icon={<UploadFileRounded />}
          tone="gold"
          to="/employee/requests?mine=1&status=AWAITING_DOCUMENTS"
        />
      </Grid>
      <Grid size={{ xs: 6, md: 3 }}>
        <StatCard
          size="compact"
          label={t("home.stats.unassigned")}
          value={unassigned.data?.pagination.total_items}
          icon={<MoveToInboxRounded />}
          tone="error"
          to="/employee/requests?unassigned=1&status=NEW"
        />
      </Grid>
    </Grid>
  );
}
