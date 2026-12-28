import AssignmentRounded from "@mui/icons-material/AssignmentOutlined";
import BadgeRounded from "@mui/icons-material/BadgeOutlined";
import DesignServicesRounded from "@mui/icons-material/DesignServicesOutlined";
import HistoryRounded from "@mui/icons-material/HistoryOutlined";
import InsightsRounded from "@mui/icons-material/InsightsOutlined";
import MoveToInboxRounded from "@mui/icons-material/MoveToInboxOutlined";
import PersonAddRounded from "@mui/icons-material/PersonAddOutlined";
import PersonOffRounded from "@mui/icons-material/PersonOffOutlined";
import ReportProblemRounded from "@mui/icons-material/ReportProblemOutlined";
import SummarizeRounded from "@mui/icons-material/SummarizeOutlined";
import WarningAmberRounded from "@mui/icons-material/WarningAmberOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Grid from "@mui/material/Grid2";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { LinkCard } from "@/components/common/LinkCard";
import { StatCard } from "@/components/common/StatCard";
import { WelcomeBanner } from "@/components/common/WelcomeBanner";
import { useCurrentUser } from "@/features/auth";
import { useComplaints } from "@/features/feedback/hooks";
import { useStalled } from "@/features/reports/hooks";
import { useRequests } from "@/features/requests/hooks";
import { useUsers } from "@/features/users/hooks";
import { tx } from "@/lib/data-text";

import { HomeTrendCard } from "./HomeTrendCard";

/** Department Manager home: real counts of the department (staff, requests, stalled requests, complaints). */
export default function ManagerHomePage() {
  const { t } = useTranslation("ui");
  const user = useCurrentUser();
  const active = useUsers({ status: "ACTIVE", page_size: 1 });
  const disabled = useUsers({ status: "DISABLED", page_size: 1 });
  const unassigned = useRequests({ unassigned: true, status: "NEW", page_size: 1 });
  const stalled = useStalled({});
  const complaints = useComplaints({ status: "OPEN", page_size: 1 });

  const stats = [
    {
      label: t("home.stats.unassigned"),
      value: unassigned.data?.pagination.total_items,
      icon: <MoveToInboxRounded />,
      to: "/manager/requests?unassigned=1&status=NEW",
      tone: "gold" as const,
    },
    {
      label: t("home.stats.stalled"),
      value: stalled.data?.stalled.length,
      icon: <WarningAmberRounded />,
      to: "/manager/stalled",
      tone: "error" as const,
    },
    {
      label: t("home.stats.openComplaints"),
      value: complaints.data?.pagination.total_items,
      icon: <ReportProblemRounded />,
      to: "/manager/complaints?status=OPEN",
      tone: "error" as const,
    },
    {
      label: t("home.stats.activeEmployees"),
      value: active.data?.pagination.total_items,
      icon: <BadgeRounded />,
      to: "/manager/employees?status=ACTIVE",
      tone: "primary" as const,
    },
    {
      label: t("home.stats.disabledEmployees"),
      value: disabled.data?.pagination.total_items,
      icon: <PersonOffRounded />,
      to: "/manager/employees?status=DISABLED",
      tone: "primary" as const,
    },
  ];

  return (
    <>
      <WelcomeBanner
        body={t("home.managerBody", { department: tx(user?.department) })}
        actions={
          <Button
            variant="contained"
            component={RouterLink}
            to="/manager/employees/new"
            startIcon={<PersonAddRounded />}
          >
            {t("users.addEmployee")}
          </Button>
        }
      />
      {/* The two figures that need action first, large; the rest in a compact row. */}
      <Grid container spacing={2}>
        {stats.map((stat, index) => (
          <Grid key={stat.to} size={index < 2 ? { xs: 12, sm: 6 } : { xs: 4 }}>
            <StatCard
              label={stat.label}
              value={stat.value}
              icon={stat.icon}
              tone={stat.tone}
              to={stat.to}
              size={index < 2 ? "feature" : "compact"}
            />
          </Grid>
        ))}
      </Grid>
      <HomeTrendCard dashboardPath="/manager/dashboard" />
      <Typography variant="subtitle1" component="h2" sx={{ mt: 4, mb: 1.5 }}>
        {t("home.quickActions")}
      </Typography>
      <Box
        sx={{
          display: "grid",
          gap: 1.5,
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(3, 1fr)" },
        }}
      >
        <LinkCard
          to="/manager/requests"
          icon={<AssignmentRounded />}
          title={t("home.links.departmentRequests")}
        />
        <LinkCard to="/manager/dashboard" icon={<InsightsRounded />} title={t("home.links.dashboard")} />
        <LinkCard to="/manager/reports" icon={<SummarizeRounded />} title={t("home.links.reports")} />
        <LinkCard
          to="/manager/complaints"
          icon={<ReportProblemRounded />}
          title={t("home.links.complaintsManage")}
        />
        <LinkCard to="/manager/services" icon={<DesignServicesRounded />} title={t("home.links.services")} />
        <LinkCard to="/manager/activity-log" icon={<HistoryRounded />} title={t("home.links.activityLog")} />
      </Box>
    </>
  );
}
