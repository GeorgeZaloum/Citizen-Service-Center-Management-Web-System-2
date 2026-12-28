import ApartmentRounded from "@mui/icons-material/ApartmentOutlined";
import AssignmentRounded from "@mui/icons-material/AssignmentOutlined";
import WarningAmberRounded from "@mui/icons-material/WarningAmberOutlined";
import GroupsRounded from "@mui/icons-material/GroupsOutlined";
import PersonRounded from "@mui/icons-material/PersonOutlined";
import ReportProblemRounded from "@mui/icons-material/ReportProblemOutlined";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Grid from "@mui/material/Grid2";
import Link from "@mui/material/Link";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { StatCard } from "@/components/common/StatCard";
import { WelcomeBanner } from "@/components/common/WelcomeBanner";
import { useDepartments } from "@/features/departments/hooks";
import { useComplaints } from "@/features/feedback/hooks";
import { useStalled } from "@/features/reports/hooks";
import { useRequests } from "@/features/requests/hooks";
import { useUsers } from "@/features/users/hooks";
import { tx } from "@/lib/data-text";

import { HomeTrendCard } from "./HomeTrendCard";

/** System Administrator home: counts read from the lists, and the departments without a manager. */
export default function AdminHomePage() {
  const { t } = useTranslation("ui");
  const departments = useDepartments({ page_size: 100 });
  const users = useUsers({ page_size: 1 });
  const citizens = useUsers({ role: "CITIZEN", page_size: 1 });
  const openRequests = useRequests({ status: "IN_PROGRESS", page_size: 1 });
  const stalled = useStalled({});
  const complaints = useComplaints({ status: "OPEN", page_size: 1 });
  const withoutManager = departments.data?.items.filter((department) => !department.has_managers);

  return (
    <>
      <WelcomeBanner
        body={t("home.adminBody")}
        actions={
          <>
            <Button variant="contained" component={RouterLink} to="/admin/departments/new">
              {t("departments.add")}
            </Button>
            <Button variant="outlined" component={RouterLink} to="/admin/users/new-manager">
              {t("users.addManager")}
            </Button>
          </>
        }
      />
      {!!withoutManager?.length && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          {t("home.noManagerAlert")}
          {withoutManager.map((department, index) => (
            <Fragment key={department.id}>
              {index > 0 && t("list.separator", { ns: "common" })}
              <Link component={RouterLink} to={`/admin/departments/${department.id}`} fontWeight={600}>
                {tx(department)}
              </Link>
            </Fragment>
          ))}
        </Alert>
      )}
      {/* What needs action first, large: requests in progress and stalled requests. The structure of
          the center (departments, accounts, complaints) in a compact row under them. */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <StatCard
            size="feature"
            label={t("home.stats.openRequests")}
            value={openRequests.data?.pagination.total_items}
            icon={<AssignmentRounded />}
            to="/admin/requests?status=IN_PROGRESS"
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <StatCard
            size="feature"
            label={t("home.stats.stalled")}
            value={stalled.data?.stalled.length}
            icon={<WarningAmberRounded />}
            tone="error"
            to="/admin/stalled"
          />
        </Grid>
        {[
          {
            label: t("home.stats.departments"),
            value: departments.data?.pagination.total_items,
            icon: <ApartmentRounded />,
            to: "/admin/departments",
          },
          {
            label: t("home.stats.departmentsWithoutManager"),
            value: withoutManager?.length,
            icon: <ReportProblemRounded />,
            tone: "gold" as const,
            to: "/admin/departments",
          },
          {
            label: t("home.stats.users"),
            value: users.data?.pagination.total_items,
            icon: <GroupsRounded />,
            to: "/admin/users",
          },
          {
            label: t("home.stats.citizens"),
            value: citizens.data?.pagination.total_items,
            icon: <PersonRounded />,
            to: "/admin/users?role=CITIZEN",
          },
          {
            label: t("home.stats.openComplaints"),
            value: complaints.data?.pagination.total_items,
            icon: <ReportProblemRounded />,
            tone: "error" as const,
            to: "/admin/complaints?status=OPEN",
          },
        ].map((stat) => (
          <Grid key={stat.label} size={{ xs: 6, sm: 4, lg: 2.4 }}>
            <StatCard size="compact" {...stat} />
          </Grid>
        ))}
      </Grid>
      <HomeTrendCard dashboardPath="/admin/dashboard" />
    </>
  );
}
