/** The archive is searched by the employee and the Department Manager (own department) and the System Administrator. */
export type ArchiveScope = "employee" | "manager" | "admin";

export const ARCHIVE_BASE: Record<ArchiveScope, string> = {
  employee: "/employee/archive",
  manager: "/manager/archive",
  admin: "/admin/archive",
};
