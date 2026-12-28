import CloseRounded from "@mui/icons-material/CloseOutlined";
import SearchRounded from "@mui/icons-material/SearchOutlined";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import type { SxProps, Theme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Visible label, so the field is not mistaken for a filter of its own; defaults to "بحث". */
  label?: string;
  /** What the search matches. */
  placeholder?: string;
  size?: "small" | "medium";
  sx?: SxProps<Theme>;
}

/** The search box of the list pages: a visible label, a search icon and a button that clears it. */
export function SearchField({ value, onChange, label, placeholder, size = "small", sx }: SearchFieldProps) {
  const { t } = useTranslation();
  return (
    <TextField
      size={size}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      label={label ?? t("actions.search")}
      placeholder={placeholder}
      // Never squeezed by the filters beside it: below its minimum width the toolbar wraps instead.
      sx={{ flexGrow: 1, minWidth: { md: 260 }, ...sx }}
      slotProps={{
        inputLabel: { shrink: true },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchRounded fontSize="small" />
            </InputAdornment>
          ),
          endAdornment: value && (
            <InputAdornment position="end">
              <IconButton size="small" onClick={() => onChange("")} aria-label={t("actions.clearFilters")}>
                <CloseRounded fontSize="small" />
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
