import AdminPanelSettingsRounded from "@mui/icons-material/AdminPanelSettingsRounded";
import ApartmentRounded from "@mui/icons-material/ApartmentRounded";
import BadgeRounded from "@mui/icons-material/BadgeRounded";
import GroupsRounded from "@mui/icons-material/GroupsRounded";
import HomeRounded from "@mui/icons-material/HomeRounded";
import PersonRounded from "@mui/icons-material/PersonRounded";
import AssignmentRounded from "@mui/icons-material/AssignmentRounded";
import HubRounded from "@mui/icons-material/HubRounded";
import MailRounded from "@mui/icons-material/MailRounded";
import TravelExploreRounded from "@mui/icons-material/TravelExploreRounded";
import InventoryRounded from "@mui/icons-material/InventoryRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import DesignServicesRounded from "@mui/icons-material/DesignServicesRounded";
import SettingsRounded from "@mui/icons-material/SettingsRounded";
import StorefrontRounded from "@mui/icons-material/StorefrontRounded";
import InsightsRounded from "@mui/icons-material/InsightsRounded";
import ReportProblemRounded from "@mui/icons-material/ReportProblemRounded";
import SummarizeRounded from "@mui/icons-material/SummarizeRounded";
import HistoryRounded from "@mui/icons-material/HistoryRounded";
import type { SvgIconComponent } from "@mui/icons-material";

import type { Role } from "@/api/contracts";

export interface NavItem {
  /** i18n key: `nav.` of the common namespace, `services:nav.` (Sprint 2) or `requests:nav.` (Sprint 3), `feedback:nav.` (Sprint 5) */
  labelKey: string;
  to: string;
  icon: SvgIconComponent;
  /** Match only this exact path (home links). */
  end?: boolean;
}

const PROFILE: NavItem = { labelKey: "nav.profile", to: "/account/profile", icon: PersonRounded };
const CATALOG: NavItem = { labelKey: "services:nav.catalog", to: "/services", icon: StorefrontRounded };
const archive = (to: string): NavItem => ({ labelKey: "requests:nav.archive", to, icon: InventoryRounded });

/** Each role's menu (the permission matrix, section 5 of the project file). */
export const NAVIGATION: Record<Role, NavItem[]> = {
  CITIZEN: [
    { labelKey: "nav.home", to: "/citizen", icon: HomeRounded, end: true },
    { labelKey: "requests:nav.myRequests", to: "/citizen/requests", icon: ReceiptLongRounded },
    { labelKey: "notifications:nav.track", to: "/citizen/track", icon: TravelExploreRounded },
    { labelKey: "feedback:nav.myComplaints", to: "/citizen/complaints", icon: ReportProblemRounded },
    CATALOG,
    PROFILE,
  ],
  EMPLOYEE: [
    { labelKey: "nav.home", to: "/employee", icon: HomeRounded, end: true },
    { labelKey: "services:nav.requests", to: "/employee/requests", icon: AssignmentRounded },
    archive("/employee/archive"),
    PROFILE,
  ],
  DEPT_MANAGER: [
    { labelKey: "nav.home", to: "/manager", icon: HomeRounded, end: true },
    { labelKey: "nav.employees", to: "/manager/employees", icon: BadgeRounded },
    { labelKey: "services:nav.services", to: "/manager/services", icon: DesignServicesRounded },
    { labelKey: "notifications:nav.departmentRequests", to: "/manager/requests", icon: AssignmentRounded },
    archive("/manager/archive"),
    { labelKey: "feedback:nav.dashboard", to: "/manager/dashboard", icon: InsightsRounded },
    { labelKey: "feedback:nav.reports", to: "/manager/reports", icon: SummarizeRounded },
    { labelKey: "feedback:nav.complaints", to: "/manager/complaints", icon: ReportProblemRounded },
    { labelKey: "feedback:nav.activityLog", to: "/manager/activity-log", icon: HistoryRounded },
    PROFILE,
  ],
  SYSTEM_ADMIN: [
    { labelKey: "nav.home", to: "/admin", icon: AdminPanelSettingsRounded, end: true },
    { labelKey: "nav.departments", to: "/admin/departments", icon: ApartmentRounded },
    { labelKey: "nav.users", to: "/admin/users", icon: GroupsRounded },
    { labelKey: "services:nav.allServices", to: "/admin/services", icon: DesignServicesRounded },
    { labelKey: "notifications:nav.allRequests", to: "/admin/requests", icon: AssignmentRounded },
    archive("/admin/archive"),
    { labelKey: "feedback:nav.dashboard", to: "/admin/dashboard", icon: InsightsRounded },
    { labelKey: "feedback:nav.reports", to: "/admin/reports", icon: SummarizeRounded },
    { labelKey: "feedback:nav.complaints", to: "/admin/complaints", icon: ReportProblemRounded },
    { labelKey: "feedback:nav.activityLog", to: "/admin/activity-log", icon: HistoryRounded },
    { labelKey: "nav.settings", to: "/admin/settings", icon: SettingsRounded },
    { labelKey: "requests:nav.integrations", to: "/admin/integrations", icon: HubRounded },
    { labelKey: "notifications:nav.templates", to: "/admin/notification-templates", icon: MailRounded },
    PROFILE,
  ],
};
