import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import type { FilterMeta, FilterValues } from "@/components/common/ColumnFilter";

// The last column description each table received: a reload with filters in the address sends
// them on the very first request, before the server has described the columns again.
const known = new Map<string, FilterMeta>();

/**
 * Filtering and sorting an existing table by every column (professor's note 6), kept in the address
 * like the table's other filters. `params` are the column parameters to add to the list request;
 * `tableProps(meta)` gives the DataTable its filter row once the server has described the columns.
 */
export function useColumnFilters(table: string) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [meta, setMeta] = useState<FilterMeta | undefined>(known.get(table));
  const keys = new Set(["ordering", ...(meta?.columns.flatMap((column) => column.params) ?? [])]);
  const params: Record<string, string> = {};
  for (const [key, value] of searchParams) if (keys.has(key) && value) params[key] = value;

  const tableProps = (next: FilterMeta | undefined) => ({
    filterMeta: next,
    filterValues: Object.fromEntries(searchParams) as FilterValues,
    onFilterChange: (values: FilterValues) => {
      const updated = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(values)) {
        if (value) updated.set(key, value);
        else updated.delete(key);
      }
      updated.delete("page");
      setSearchParams(updated, { replace: true });
    },
  });

  return { params, tableProps, remember: setMeta };
}

/** Stores the description the server sent, so later requests send the filters it understands. */
export function useRememberFilters(
  table: string,
  meta: FilterMeta | undefined,
  remember: (meta: FilterMeta) => void,
) {
  useEffect(() => {
    if (meta) {
      known.set(table, meta);
      remember(meta);
    }
  }, [table, meta, remember]);
}
