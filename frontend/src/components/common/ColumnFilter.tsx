import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardOutlined";
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardOutlined";
import FilterAltRounded from "@mui/icons-material/FilterAltOutlined";
import FilterListRounded from "@mui/icons-material/FilterListOutlined";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * One column as the server describes it in `meta.filters.columns` (shared/filters on the backend):
 * its type and the query parameters it reads. The filter row is built from this, so a table never
 * offers a filter the server would refuse (professor's note 6: filter by every column).
 */
export interface FilterColumnMeta {
  key: string;
  type: "text" | "choice" | "id" | "number" | "date" | "boolean" | "sort_only";
  params: string[];
  sortable: boolean;
  choices?: string[];
}

export interface FilterMeta {
  columns: FilterColumnMeta[];
  applied: Record<string, string>;
}

export type FilterValues = Record<string, string>;

/** The filter fields of one column, for its type (used in the filter panel). */
export function ColumnFilterFields({
  column,
  draft,
  setDraft,
  choiceLabel,
}: {
  column: FilterColumnMeta;
  draft: FilterValues;
  setDraft: (update: (current: FilterValues) => FilterValues) => void;
  choiceLabel?: (value: string) => string;
}): ReactNode {
  const { t } = useTranslation("admin");
  const set = (param: string) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [param]: event.target.value }));
  const [first, second] = column.params;
  switch (column.type) {
    case "id":
      // A related record by id: the table offers "not set" only (ids mean nothing to a reader).
      return (
        <FormControlLabel
          control={
            <Checkbox
              size="small"
              checked={draft[first] === "none"}
              onChange={(event) =>
                setDraft((current) => ({ ...current, [first]: event.target.checked ? "none" : "" }))
              }
            />
          }
          label={t("filters.notSet")}
        />
      );
    case "text":
      return (
        <TextField
          size="small"
          autoFocus
          label={t("filters.contains")}
          value={draft[first] ?? ""}
          onChange={set(first)}
        />
      );
    case "number":
    case "date":
      return (
        <Stack direction="row" spacing={1}>
          {[first, second].map((param, index) => (
            <TextField
              key={param}
              size="small"
              type={column.type === "date" ? "date" : "number"}
              label={index ? t("filters.to") : t("filters.from")}
              value={draft[param] ?? ""}
              onChange={set(param)}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr" } }}
            />
          ))}
        </Stack>
      );
    case "boolean":
      return (
        <TextField select size="small" value={draft[first] ?? ""} onChange={set(first)}>
          <MenuItem value="">{t("filters.any")}</MenuItem>
          <MenuItem value="true">{t("filters.yes")}</MenuItem>
          <MenuItem value="false">{t("filters.no")}</MenuItem>
        </TextField>
      );
    case "choice": {
      const chosen = new Set((draft[first] ?? "").split(",").filter(Boolean));
      return (
        <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 1 }}>
          {(column.choices ?? []).map((choice) => (
            <FormControlLabel
              key={choice}
              control={
                <Checkbox
                  size="small"
                  checked={chosen.has(choice)}
                  onChange={(event) => {
                    const next = new Set(chosen);
                    if (event.target.checked) next.add(choice);
                    else next.delete(choice);
                    setDraft((current) => ({ ...current, [first]: [...next].join(",") }));
                  }}
                />
              }
              label={choiceLabel ? choiceLabel(choice) : choice}
            />
          ))}
        </Box>
      );
    }
    default:
      return null;
  }
}

interface ColumnHeaderProps {
  header: ReactNode;
  column?: FilterColumnMeta;
  values: FilterValues;
  onChange: (values: FilterValues) => void;
  /** How a choice value is shown (a status label, say); the raw value by default. */
  choiceLabel?: (value: string) => string;
}

/**
 * A table header with its own sorting (click the title: ascending, descending, off) and its own filter
 * (the funnel beside it opens a small popover with the fields of this column's type).
 */
export function ColumnHeader({ header, column, values, onChange, choiceLabel }: ColumnHeaderProps) {
  const { t } = useTranslation("admin");
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState<FilterValues>({});
  if (!column) return <>{header}</>;

  const ordering = values.ordering ?? "";
  const sortedAsc = ordering === column.key;
  const sortedDesc = ordering === `-${column.key}`;
  const active = column.params.some((param) => values[param]);
  const filterable = column.type !== "sort_only" && column.params.length > 0;

  const toggleSort = () => {
    const next = sortedAsc ? `-${column.key}` : sortedDesc ? "" : column.key;
    onChange({ ...values, ordering: next, page: "" });
  };
  const open = (event: MouseEvent<HTMLElement>) => {
    setDraft(Object.fromEntries(column.params.map((param) => [param, values[param] ?? ""])));
    setAnchor(event.currentTarget);
  };
  const apply = (event?: FormEvent) => {
    event?.preventDefault();
    onChange({ ...values, ...draft, page: "" });
    setAnchor(null);
  };
  const clear = () => {
    onChange({ ...values, ...Object.fromEntries(column.params.map((param) => [param, ""])), page: "" });
    setAnchor(null);
  };

  return (
    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.25 }}>
      {column.sortable ? (
        <ButtonBase
          onClick={toggleSort}
          aria-sort={sortedAsc ? "ascending" : sortedDesc ? "descending" : undefined}
          sx={{
            font: "inherit",
            fontWeight: "inherit",
            color: sortedAsc || sortedDesc ? "text.primary" : "inherit",
            borderRadius: 0.5,
            px: 0.25,
            gap: 0.25,
            "& .sort-hint": { opacity: 0, transition: "opacity 150ms" },
            "&:hover .sort-hint, &:focus-visible .sort-hint": { opacity: 0.5 },
          }}
        >
          {header}
          {sortedAsc ? (
            <ArrowUpwardRounded sx={{ fontSize: 15 }} />
          ) : sortedDesc ? (
            <ArrowDownwardRounded sx={{ fontSize: 15 }} />
          ) : (
            <ArrowUpwardRounded className="sort-hint" sx={{ fontSize: 15 }} />
          )}
        </ButtonBase>
      ) : (
        header
      )}
      {filterable && (
        <>
          <IconButton
            size="small"
            onClick={open}
            aria-label={`${t("filters.filter")}: ${typeof header === "string" ? header : ""}`}
            sx={{ color: active ? "primary.main" : "text.disabled", "&:hover": { color: "text.primary" } }}
          >
            <Badge variant="dot" color="primary" invisible={!active}>
              {active ? (
                <FilterAltRounded sx={{ fontSize: 17 }} />
              ) : (
                <FilterListRounded sx={{ fontSize: 17 }} />
              )}
            </Badge>
          </IconButton>
          <Popover
            open={!!anchor}
            anchorEl={anchor}
            onClose={() => setAnchor(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          >
            <Box
              component="form"
              onSubmit={apply}
              sx={{ p: 2, display: "grid", gap: 1.5, minWidth: 240, maxWidth: 360 }}
            >
              <ColumnFilterFields
                column={column}
                draft={draft}
                setDraft={setDraft}
                choiceLabel={choiceLabel}
              />
              <Stack direction="row" spacing={1} justifyContent="flex-end">
                <Button size="small" color="inherit" onClick={clear}>
                  {t("filters.clear")}
                </Button>
                <Button size="small" variant="contained" type="submit">
                  {t("filters.apply")}
                </Button>
              </Stack>
            </Box>
          </Popover>
        </>
      )}
    </Box>
  );
}
