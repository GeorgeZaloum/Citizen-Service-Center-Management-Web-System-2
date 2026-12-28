import AdminPanelSettingsRounded from "@mui/icons-material/AdminPanelSettingsOutlined";
import ApartmentRounded from "@mui/icons-material/ApartmentOutlined";
import BadgeRounded from "@mui/icons-material/BadgeOutlined";
import GroupsRounded from "@mui/icons-material/GroupsOutlined";
import HomeRounded from "@mui/icons-material/HomeOutlined";
import PersonRounded from "@mui/icons-material/PersonOutlined";
import AssignmentRounded from "@mui/icons-material/AssignmentOutlined";
import HubRounded from "@mui/icons-material/HubOutlined";
import MailRounded from "@mui/icons-material/MailOutlined";
import TravelExploreRounded from "@mui/icons-material/TravelExploreOutlined";
import InventoryRounded from "@mui/icons-material/InventoryOutlined";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongOutlined";
import DesignServicesRounded from "@mui/icons-material/DesignServicesOutlined";
import SettingsRounded from "@mui/icons-material/SettingsOutlined";
import StorefrontRounded from "@mui/icons-material/StorefrontOutlined";
import InsightsRounded from "@mui/icons-material/InsightsOutlined";
import ReportProblemRounded from "@mui/icons-material/ReportProblemOutlined";
import SummarizeRounded from "@mui/icons-material/SummarizeOutlined";
import HistoryRounded from "@mui/icons-material/HistoryOutlined";
import LocalPostOfficeRounded from "@mui/icons-material/LocalPostOfficeOutlined";
import EventRounded from "@mui/icons-material/EventOutlined";
import VisibilityRounded from "@mui/icons-material/VisibilityOutlined";
import ScheduleRounded from "@mui/icons-material/ScheduleOutlined";
import WebRounded from "@mui/icons-material/WebOutlined";
import type { SvgIconComponent } from "@mui/icons-material";

import type { Role } from "@/api/contracts";

export type NavGroup = "overview" | "operations" | "structure" | "department" | "system" | "record";

export interface NavItem {
  /** i18n key: `nav.` of the common namespace, `services:nav.` (Sprint 2) or `requests:nav.` (Sprint 3), `feedback:nav.` (Sprint 5) */
  labelKey: string;
  to: string;
  icon: SvgIconComponent;
  /** Match only this exact path (home links). */
  end?: boolean;
  /** The sidebar section (managers); the citizen and the employee have a flat top/bottom bar. */
  group?: NavGroup;
}

const PROFILE: NavItem = { labelKey: "nav.profile", to: "/account/profile", icon: PersonRounded };
const CATALOG: NavItem = { labelKey: "services:nav.catalog", to: "/services", icon: StorefrontRounded };
const archive = (to: string): NavItem => ({
  labelKey: "requests:nav.archive",
  to,
  icon: InventoryRounded,
  group: "operations",
});

/** Each role's menu (the permission matrix, section 5 of the project file), in sidebar order. */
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
    { labelKey: "nav.home", to: "/manager", icon: HomeRounded, end: true, group: "overview" },
    {
      labelKey: "feedback:nav.dashboard",
      to: "/manager/dashboard",
      icon: InsightsRounded,
      group: "overview",
    },
    { labelKey: "admin:nav.oversight", to: "/manager/oversight", icon: VisibilityRounded, group: "overview" },
    { labelKey: "feedback:nav.reports", to: "/manager/reports", icon: SummarizeRounded, group: "overview" },
    {
      labelKey: "notifications:nav.departmentRequests",
      to: "/manager/requests",
      icon: AssignmentRounded,
      group: "operations",
    },
    archive("/manager/archive"),
    {
      labelKey: "feedback:nav.complaints",
      to: "/manager/complaints",
      icon: ReportProblemRounded,
      group: "operations",
    },
    { labelKey: "nav.employees", to: "/manager/employees", icon: BadgeRounded, group: "department" },
    {
      labelKey: "services:nav.services",
      to: "/manager/services",
      icon: DesignServicesRounded,
      group: "department",
    },
    {
      labelKey: "feedback:nav.activityLog",
      to: "/manager/activity-log",
      icon: HistoryRounded,
      group: "record",
    },
  ],
  SYSTEM_ADMIN: [
    { labelKey: "nav.home", to: "/admin", icon: AdminPanelSettingsRounded, end: true, group: "overview" },
    { labelKey: "feedback:nav.dashboard", to: "/admin/dashboard", icon: InsightsRounded, group: "overview" },
    { labelKey: "admin:nav.oversight", to: "/admin/oversight", icon: VisibilityRounded, group: "overview" },
    { labelKey: "feedback:nav.reports", to: "/admin/reports", icon: SummarizeRounded, group: "overview" },
    {
      labelKey: "notifications:nav.allRequests",
      to: "/admin/requests",
      icon: AssignmentRounded,
      group: "operations",
    },
    archive("/admin/archive"),
    {
      labelKey: "feedback:nav.complaints",
      to: "/admin/complaints",
      icon: ReportProblemRounded,
      group: "operations",
    },
    { labelKey: "nav.departments", to: "/admin/departments", icon: ApartmentRounded, group: "structure" },
    { labelKey: "nav.users", to: "/admin/users", icon: GroupsRounded, group: "structure" },
    {
      labelKey: "services:nav.allServices",
      to: "/admin/services",
      icon: DesignServicesRounded,
      group: "structure",
    },
    {
      labelKey: "services:nav.stamps",
      to: "/admin/stamps",
      icon: LocalPostOfficeRounded,
      group: "structure",
    },
    { labelKey: "nav.settings", to: "/admin/settings", icon: SettingsRounded, group: "system" },
    { labelKey: "admin:nav.calendar", to: "/admin/calendar", icon: EventRounded, group: "system" },
    { labelKey: "admin:nav.automation", to: "/admin/automation", icon: ScheduleRounded, group: "system" },
    { labelKey: "admin:nav.landing", to: "/admin/landing", icon: WebRounded, group: "system" },
    { labelKey: "requests:nav.integrations", to: "/admin/integrations", icon: HubRounded, group: "system" },
    {
      labelKey: "notifications:nav.templates",
      to: "/admin/notification-templates",
      icon: MailRounded,
      group: "system",
    },
    {
      labelKey: "feedback:nav.activityLog",
      to: "/admin/activity-log",
      icon: HistoryRounded,
      group: "record",
    },
  ],
};

/** The manager's items in sidebar sections, in order of first appearance. */
export function groupNavigation(items: NavItem[]): { group: NavGroup | undefined; items: NavItem[] }[] {
  const sections: { group: NavGroup | undefined; items: NavItem[] }[] = [];
  for (const item of items) {
    const last = sections[sections.length - 1];
    if (last && last.group === item.group) last.items.push(item);
    else sections.push({ group: item.group, items: [item] });
  }
  return sections;
}
