import AttachFileRounded from "@mui/icons-material/AttachFileOutlined";
import NotesRounded from "@mui/icons-material/NotesOutlined";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import type { RequiredAttachment, ServiceField } from "@/api/contracts";
import { tx } from "@/lib/data-text";

/** The fields and documents a service asks for, as the citizen reads them (UC-28 step 2). */
export function ServiceRequirements({
  fields,
  attachments,
}: {
  fields: ServiceField[];
  attachments: RequiredAttachment[];
}) {
  const { t } = useTranslation("services");
  return (
    <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
      <Box>
        <Typography variant="h6" component="h2" gutterBottom>
          {t("catalog.formFields")}
        </Typography>
        {fields.length ? (
          <List dense disablePadding>
            {fields.map((field) => (
              <ListItem key={field.id} disableGutters>
                <ListItemIcon sx={{ minWidth: 36 }}>
                  <NotesRounded fontSize="small" color="action" />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <>
                      {tx(field, "label")}
                      {field.is_required && (
                        <Box
                          component="span"
                          sx={{ color: "error.main", ml: 0.5 }}
                          aria-label={t("builder.required")}
                        >
                          {" *"}
                        </Box>
                      )}
                    </>
                  }
                  secondary={[t(`fieldType.${field.field_type}`), tx(field, "help_text")]
                    .filter(Boolean)
                    .join(" · ")}
                />
              </ListItem>
            ))}
          </List>
        ) : (
          <Typography color="text.secondary">{t("catalog.noFormFields")}</Typography>
        )}
      </Box>
      <Box>
        <Typography variant="h6" component="h2" gutterBottom>
          {t("catalog.attachments")}
        </Typography>
        {attachments.length ? (
          <List dense disablePadding>
            {attachments.map((attachment) => (
              <ListItem key={attachment.id} disableGutters alignItems="flex-start">
                <ListItemIcon sx={{ minWidth: 36, mt: 0.5 }}>
                  <AttachFileRounded fontSize="small" color="action" />
                </ListItemIcon>
                <ListItemText
                  primary={
                    <>
                      {tx(attachment)}
                      {attachment.is_required && (
                        <Box component="span" sx={{ color: "error.main" }} aria-label={t("builder.required")}>
                          {" *"}
                        </Box>
                      )}
                    </>
                  }
                  secondary={
                    <Box component="span" sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
                      {tx(attachment, "description") && (
                        <Box component="span" sx={{ width: "100%" }}>
                          {tx(attachment, "description")}
                        </Box>
                      )}
                      {attachment.allowed_types.map((type) => (
                        <Chip key={type} size="small" label={type} variant="outlined" component="span" />
                      ))}
                      <Chip
                        size="small"
                        component="span"
                        label={t("builder.upToSize", { size: attachment.max_size_mb })}
                      />
                    </Box>
                  }
                />
              </ListItem>
            ))}
          </List>
        ) : (
          <Typography color="text.secondary">{t("catalog.noAttachments")}</Typography>
        )}
      </Box>
    </Box>
  );
}
