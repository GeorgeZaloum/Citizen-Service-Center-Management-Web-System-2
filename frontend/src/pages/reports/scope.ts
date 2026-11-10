import { useSearchParams } from "react-router-dom";

import type { ScopeParams } from "@/api/contracts";
import { formatNumber } from "@/lib/format";

export type ReportScopeName = "manager" | "admin";
export const AREA_BASE: Record<ReportScopeName, string> = { manager: "/manager", admin: "/admin" };

export function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** The period and filters live in the URL, so a page can be shared and reloaded as it is. */
export function useScopeParams(keys: (keyof ScopeParams)[] = ["department", "service", "employee"]) {
  const [params, setParams] = useSearchParams();
  const dateFrom = params.get("date_from") ?? "";
  const dateTo = params.get("date_to") ?? "";
  const invalid = (!!dateFrom && !!dateTo && dateFrom > dateTo) || dateFrom > today() || dateTo > today();
  const scope: ScopeParams = {
    // An invalid period is never sent: the field shows why and the previous indicators stay (UC-60 4a).
    date_from: invalid ? undefined : dateFrom || undefined,
    date_to: invalid ? undefined : dateTo || undefined,
  };
  for (const key of keys) {
    const value = Number(params.get(key));
    if (value) (scope as Record<string, number>)[key] = value;
  }
  const update = (changes: Record<string, string | number | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    if (resetPage) next.delete("page");
    setParams(next, { replace: true });
  };
  return { params, scope, dateFrom, dateTo, invalid, update, reset: () => setParams(new URLSearchParams()) };
}

/** "—" for an average with no data behind it. */
export function avg(value: number | null | undefined, suffix = ""): string {
  return value === null || value === undefined ? "—" : `${formatNumber(value)}${suffix}`;
}
