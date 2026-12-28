import Box from "@mui/material/Box";
import { lazy, Suspense, type ReactNode } from "react";
import { createBrowserRouter, Navigate, type RouteObject } from "react-router-dom";

import { RequireAuth, RequireRole, RoleHomeRedirect } from "@/components/guards/RouteGuards";
import { AppShell } from "@/components/layout/AppShell";
import { EagleLoader } from "@/components/eagle/EagleLoader";
import { PublicLayout } from "@/components/layout/PublicLayout";

const LandingPage = lazy(() => import("@/pages/public/landing/LandingPage"));
const GovernoratePage = lazy(() => import("@/pages/governorates/GovernoratePage"));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage"));
const DesignSystemPage = lazy(() => import("@/pages/DesignSystemPage"));
const EagleLabPage = lazy(() => import("@/pages/lab/EagleLabPage"));
const ProfilePage = lazy(() => import("@/pages/account/ProfilePage"));
const ChangePasswordPage = lazy(() => import("@/pages/account/ChangePasswordPage"));
const MemberHomePage = lazy(() => import("@/pages/home/MemberHomePage"));
const ManagerHomePage = lazy(() => import("@/pages/home/ManagerHomePage"));
const AdminHomePage = lazy(() => import("@/pages/home/AdminHomePage"));
const UsersListPage = lazy(() => import("@/pages/users/UsersListPage"));
const StaffCreatePage = lazy(() => import("@/pages/users/StaffCreatePage"));
const UserDetailPage = lazy(() => import("@/pages/users/UserDetailPage"));
const DepartmentsListPage = lazy(() => import("@/pages/departments/DepartmentsListPage"));
const DepartmentCreatePage = lazy(() => import("@/pages/departments/DepartmentCreatePage"));
const DepartmentDetailPage = lazy(() => import("@/pages/departments/DepartmentDetailPage"));
const CenterSettingsPage = lazy(() => import("@/pages/settings/CenterSettingsPage"));
const ServicesListPage = lazy(() => import("@/pages/services/ServicesListPage"));
const ServiceCreatePage = lazy(() => import("@/pages/services/ServiceCreatePage"));
const ServiceDetailPage = lazy(() => import("@/pages/services/ServiceDetailPage"));
const CatalogPage = lazy(() => import("@/pages/catalog/CatalogPage"));
const CatalogServicePage = lazy(() => import("@/pages/catalog/CatalogServicePage"));
const RequestsListPage = lazy(() => import("@/pages/requests/RequestsListPage"));
const RequestDetailPage = lazy(() => import("@/pages/requests/RequestDetailPage"));
const MyRequestsPage = lazy(() => import("@/pages/my-requests/MyRequestsPage"));
const MyRequestPage = lazy(() => import("@/pages/my-requests/MyRequestPage"));
const MyRequestReviewPage = lazy(() => import("@/pages/my-requests/MyRequestReviewPage"));
const ReceiptPage = lazy(() => import("@/pages/my-requests/ReceiptPage"));
const ArchiveListPage = lazy(() => import("@/pages/archive/ArchiveListPage"));
const ArchiveDetailPage = lazy(() => import("@/pages/archive/ArchiveDetailPage"));
const IntegrationSettingsPage = lazy(() => import("@/pages/settings/IntegrationSettingsPage"));
const NotificationsPage = lazy(() => import("@/pages/notifications/NotificationsPage"));
const NotificationTemplatesPage = lazy(() => import("@/pages/settings/NotificationTemplatesPage"));
const StampsPage = lazy(() => import("@/pages/settings/StampsPage"));
const CalendarPage = lazy(() => import("@/pages/settings/CalendarPage"));
const OversightPage = lazy(() => import("@/pages/reports/OversightPage"));
const AutomationPage = lazy(() => import("@/pages/settings/AutomationPage"));
const LandingAdminPage = lazy(() => import("@/pages/settings/LandingAdminPage"));
const TrackRequestPage = lazy(() => import("@/pages/my-requests/TrackRequestPage"));
const MyComplaintsPage = lazy(() => import("@/pages/my-requests/MyComplaintsPage"));
const MyComplaintPage = lazy(() =>
  import("@/pages/my-requests/MyComplaintsPage").then((module) => ({ default: module.MyComplaintPage })),
);
const ComplaintsListPage = lazy(() => import("@/pages/complaints/ComplaintsListPage"));
const ComplaintDetailPage = lazy(() => import("@/pages/complaints/ComplaintDetailPage"));
const DashboardPage = lazy(() => import("@/pages/reports/DashboardPage"));
const StalledRequestsPage = lazy(() => import("@/pages/reports/StalledRequestsPage"));
const ReportsPage = lazy(() => import("@/pages/reports/ReportsPage"));
const ActivityLogPage = lazy(() => import("@/pages/activity-log/ActivityLogPage"));

function page(element: ReactNode) {
  return (
    <Suspense
      fallback={
        <Box sx={{ py: 12, display: "grid", placeItems: "center" }}>
          <EagleLoader size={104} />
        </Box>
      }
    >
      {element}
    </Suspense>
  );
}

/** Route map of Sprints 1 – 5 (one interface per role, UC-02 step 4). */
export const routes: RouteObject[] = [
  ...(import.meta.env.DEV ? [{ path: "lab/eagle", element: page(<EagleLabPage />) }] : []),
  // The new identity's pages bring their own header and footer (no PublicLayout frame).
  // Login and registration are dialogs over the welcome page, each with its own URL: one element for the
  // three addresses, so opening a dialog does not start the page again.
  {
    element: page(<LandingPage />),
    children: [
      { index: true, element: null },
      { path: "login", element: null },
      { path: "register", element: null },
    ],
  },
  { path: "governorates/:slug", element: page(<GovernoratePage />) },
  {
    element: <PublicLayout />,
    children: [
      { path: "forgot-password", element: <Navigate to="/login" replace /> },
      // UC-27, UC-28: the public catalog, for visitors and every role.
      { path: "services", element: page(<CatalogPage />) },
      { path: "services/:serviceId", element: page(<CatalogServicePage />) },
      ...(import.meta.env.DEV ? [{ path: "design", element: page(<DesignSystemPage />) }] : []),
      { path: "*", element: page(<NotFoundPage />) },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: "app", element: <RoleHomeRedirect /> },
          { path: "account/profile", element: page(<ProfilePage />) },
          { path: "account/password", element: page(<ChangePasswordPage />) },
          { path: "notifications", element: page(<NotificationsPage />) },
          {
            element: <RequireRole roles={["CITIZEN"]} />,
            children: [
              { path: "citizen", element: page(<MemberHomePage />) },
              // FR-REQ-01 – 09; the payment gateway sends the citizen back to the request page.
              { path: "citizen/requests", element: page(<MyRequestsPage />) },
              { path: "citizen/track", element: page(<TrackRequestPage />) },
              { path: "citizen/requests/:requestId", element: page(<MyRequestPage />) },
              { path: "citizen/requests/:requestId/review", element: page(<MyRequestReviewPage />) },
              { path: "citizen/payments/:paymentId/receipt", element: page(<ReceiptPage />) },
              // UC-56, UC-57
              { path: "citizen/complaints", element: page(<MyComplaintsPage />) },
              { path: "citizen/complaints/:complaintId", element: page(<MyComplaintPage />) },
            ],
          },
          {
            element: <RequireRole roles={["EMPLOYEE"]} />,
            children: [
              { path: "employee", element: page(<MemberHomePage />) },
              { path: "employee/requests", element: page(<RequestsListPage scope="employee" />) },
              { path: "employee/requests/:requestId", element: page(<RequestDetailPage scope="employee" />) },
              { path: "employee/archive", element: page(<ArchiveListPage scope="employee" />) },
              { path: "employee/archive/:entryId", element: page(<ArchiveDetailPage scope="employee" />) },
            ],
          },
          {
            element: <RequireRole roles={["DEPT_MANAGER"]} />,
            children: [
              { path: "manager", element: page(<ManagerHomePage />) },
              { path: "manager/employees", element: page(<UsersListPage scope="manager" />) },
              { path: "manager/employees/new", element: page(<StaffCreatePage scope="manager" />) },
              { path: "manager/employees/:userId", element: page(<UserDetailPage scope="manager" />) },
              { path: "manager/services", element: page(<ServicesListPage scope="manager" />) },
              { path: "manager/services/new", element: page(<ServiceCreatePage />) },
              { path: "manager/services/:serviceId", element: page(<ServiceDetailPage scope="manager" />) },
              { path: "manager/requests", element: page(<RequestsListPage scope="manager" />) },
              { path: "manager/requests/:requestId", element: page(<RequestDetailPage scope="manager" />) },
              { path: "manager/archive", element: page(<ArchiveListPage scope="manager" />) },
              { path: "manager/archive/:entryId", element: page(<ArchiveDetailPage scope="manager" />) },
              // Sprint 5: UC-58, UC-60, UC-61, UC-63 – UC-66
              { path: "manager/dashboard", element: page(<DashboardPage scope="manager" />) },
              { path: "manager/stalled", element: page(<StalledRequestsPage scope="manager" />) },
              { path: "manager/reports", element: page(<ReportsPage scope="manager" />) },
              { path: "manager/complaints", element: page(<ComplaintsListPage scope="manager" />) },
              {
                path: "manager/complaints/:complaintId",
                element: page(<ComplaintDetailPage scope="manager" />),
              },
              { path: "manager/activity-log", element: page(<ActivityLogPage scope="manager" />) },
              { path: "manager/oversight", element: page(<OversightPage scope="manager" />) },
            ],
          },
          {
            element: <RequireRole roles={["SYSTEM_ADMIN"]} />,
            children: [
              { path: "admin", element: page(<AdminHomePage />) },
              { path: "admin/departments", element: page(<DepartmentsListPage />) },
              { path: "admin/departments/new", element: page(<DepartmentCreatePage />) },
              { path: "admin/departments/:departmentId", element: page(<DepartmentDetailPage />) },
              { path: "admin/users", element: page(<UsersListPage scope="admin" />) },
              { path: "admin/users/new-manager", element: page(<StaffCreatePage scope="admin" />) },
              { path: "admin/users/:userId", element: page(<UserDetailPage scope="admin" />) },
              { path: "admin/settings", element: page(<CenterSettingsPage />) },
              { path: "admin/services", element: page(<ServicesListPage scope="admin" />) },
              { path: "admin/services/:serviceId", element: page(<ServiceDetailPage scope="admin" />) },
              { path: "admin/requests", element: page(<RequestsListPage scope="admin" />) },
              { path: "admin/requests/:requestId", element: page(<RequestDetailPage scope="admin" />) },
              { path: "admin/archive", element: page(<ArchiveListPage scope="admin" />) },
              { path: "admin/archive/:entryId", element: page(<ArchiveDetailPage scope="admin" />) },
              { path: "admin/integrations", element: page(<IntegrationSettingsPage />) },
              { path: "admin/stamps", element: page(<StampsPage />) },
              { path: "admin/calendar", element: page(<CalendarPage />) },
              { path: "admin/oversight", element: page(<OversightPage scope="admin" />) },
              { path: "admin/automation", element: page(<AutomationPage />) },
              { path: "admin/landing", element: page(<LandingAdminPage />) },
              { path: "admin/notification-templates", element: page(<NotificationTemplatesPage />) },
              // Sprint 5: UC-58, UC-59, UC-62 – UC-65, UC-67
              { path: "admin/dashboard", element: page(<DashboardPage scope="admin" />) },
              { path: "admin/stalled", element: page(<StalledRequestsPage scope="admin" />) },
              { path: "admin/reports", element: page(<ReportsPage scope="admin" />) },
              { path: "admin/complaints", element: page(<ComplaintsListPage scope="admin" />) },
              { path: "admin/complaints/:complaintId", element: page(<ComplaintDetailPage scope="admin" />) },
              { path: "admin/activity-log", element: page(<ActivityLogPage scope="admin" />) },
            ],
          },
        ],
      },
    ],
  },
];

export const ROUTER_FUTURE = {
  v7_relativeSplatPath: true,
  v7_fetcherPersist: true,
  v7_normalizeFormMethod: true,
  v7_partialHydration: true,
  v7_skipActionErrorRevalidation: true,
};

export function createAppRouter() {
  return createBrowserRouter(routes, { future: ROUTER_FUTURE });
}
