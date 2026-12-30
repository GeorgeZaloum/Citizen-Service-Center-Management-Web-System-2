import AddRounded from "@mui/icons-material/AddOutlined";
import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardOutlined";
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import EditRounded from "@mui/icons-material/EditOutlined";
import PauseCircleOutlineRounded from "@mui/icons-material/PauseCircleOutlineOutlined";
import PlayCircleOutlineRounded from "@mui/icons-material/PlayCircleOutlineOutlined";
import VisibilityRounded from "@mui/icons-material/VisibilityOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import type { RequiredAttachment, ServiceDetail, ServiceField } from "@/api/contracts";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { ServiceStamps } from "@/components/services/ServiceStamps";
import { ServiceStatusChip } from "@/components/services/StatusChips";
import { costLabel, daysLabel } from "@/features/services/format";
import { useDeleteAttachment, useDeleteField, useReorderFields, useService } from "@/features/services/hooks";
import { errorMessage } from "@/lib/error-messages";
import { formatDateTime, formatNumber, joinList } from "@/lib/format";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/data-text";

import {
  AttachmentDialog,
  FieldDialog,
  PreviewDialog,
  ServiceInfoDialog,
  ServiceStatusDialog,
} from "./ServiceDialogs";
import { TranslationSection } from "./TranslationReview";
import { EagleLoader } from "@/components/eagle/EagleLoader";

function Section({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Box
          sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 2, mb: 2 }}
        >
          <Box>
            <Typography variant="h6" component="h2">
              {title}
            </Typography>
            {hint && (
              <Typography variant="body2" color="text.secondary">
                {hint}
              </Typography>
            )}
          </Box>
          {action}
        </Box>
        {children}
      </CardContent>
    </Card>
  );
}

/**
 * Manager: build the service (UC-21, UC-22, UC-24), preview and publish it (UC-23), suspend or
 * reactivate it (UC-25). Administrator: read the definition and suspend or reactivate it (UC-26).
 * The buttons follow `actions` from the server, so nothing is offered that the server would refuse.
 */
export default function ServiceDetailPage({ scope }: { scope: "manager" | "admin" }) {
  const { t } = useTranslation("services");
  const serviceId = Number(useParams().serviceId);
  const service = useService(serviceId);
  const isAdmin = scope === "admin";
  const listPath = isAdmin ? "/admin/services" : "/manager/services";

  if (service.isError) {
    return (
      <>
        <PageHeader
          title={t(isAdmin ? "nav.allServices" : "nav.services")}
          breadcrumbs={[{ label: t(isAdmin ? "nav.allServices" : "nav.services"), to: listPath }]}
        />
        <ErrorState error={service.error} onRetry={() => void service.refetch()} />
      </>
    );
  }
  if (!service.data) {
    return (
      <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
        <EagleLoader size={88} />
      </Box>
    );
  }
  return <ServiceView service={service.data} isAdmin={isAdmin} listPath={listPath} />;
}

function ServiceView({
  service,
  isAdmin,
  listPath,
}: {
  service: ServiceDetail;
  isAdmin: boolean;
  listPath: string;
}) {
  const { t } = useTranslation("services");
  const can = (action: string) => service.actions.includes(action as never);
  const [infoOpen, setInfoOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<"SUSPENDED" | "ACTIVE" | null>(null);
  const [fieldDialog, setFieldDialog] = useState<{ open: boolean; field: ServiceField | null }>({
    open: false,
    field: null,
  });
  const [attachmentDialog, setAttachmentDialog] = useState<{
    open: boolean;
    attachment: RequiredAttachment | null;
  }>({
    open: false,
    attachment: null,
  });
  const [deleting, setDeleting] = useState<
    { kind: "field"; item: ServiceField } | { kind: "attachment"; item: RequiredAttachment } | null
  >(null);
  const deleteField = useDeleteField(service.id);
  const deleteAttachment = useDeleteAttachment(service.id);
  const reorder = useReorderFields(service.id);
  const editable = !isAdmin && can("EDIT");

  const move = (index: number, offset: number) => {
    const ids = service.form_fields.map((field) => field.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    reorder.mutate(ids, { onError: (error) => toast.error(errorMessage(error)) });
  };

  const confirmDelete = () => {
    if (!deleting) return;
    const options = {
      onSuccess: () => {
        toast.success(t(deleting.kind === "field" ? "builder.fieldDeleted" : "builder.attachmentDeleted"));
        setDeleting(null);
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (deleting.kind === "field") deleteField.mutate(deleting.item.id, options);
    else deleteAttachment.mutate(deleting.item.id, options);
  };

  return (
    <>
      <PageHeader
        title={tx(service)}
        description={
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, flexWrap: "wrap" }}>
            <ServiceStatusChip status={service.status ?? "DRAFT"} />
            <Typography variant="body2" color="text.secondary">
              {service.current_version
                ? t("builder.versionValue", { version: service.current_version })
                : t("builder.noVersion")}
            </Typography>
          </Stack>
        }
        breadcrumbs={[
          { label: t(isAdmin ? "nav.allServices" : "nav.services"), to: listPath },
          { label: tx(service) },
        ]}
        actions={
          <>
            {!isAdmin && can("PREVIEW") && (
              <Button
                variant={can("PUBLISH") ? "contained" : "outlined"}
                startIcon={<VisibilityRounded />}
                onClick={() => setPreviewOpen(true)}
              >
                {can("PUBLISH") ? `${t("builder.preview")} / ${t("builder.publish")}` : t("builder.preview")}
              </Button>
            )}
            {can("SUSPEND") && (
              <Button
                color="error"
                variant="outlined"
                startIcon={<PauseCircleOutlineRounded />}
                onClick={() => setStatusTarget("SUSPENDED")}
              >
                {t("builder.suspend")}
              </Button>
            )}
            {can("ACTIVATE") && (
              <Button
                variant="contained"
                startIcon={<PlayCircleOutlineRounded />}
                onClick={() => setStatusTarget("ACTIVE")}
              >
                {t("builder.activate")}
              </Button>
            )}
          </>
        }
      />

      <Stack spacing={3}>
        {service.status === "DRAFT" && !isAdmin && <Alert severity="info">{t("builder.draftAlert")}</Alert>}
        {service.status === "SUSPENDED" && service.suspended_by_admin && (
          <Alert severity="warning">
            {t("builder.suspendedByAdmin")}
            {service.suspension_reason &&
              ` — ${t("builder.suspensionReason", { reason: service.suspension_reason })}`}
          </Alert>
        )}
        {isAdmin && <Alert severity="info">{t("builder.adminReadOnly")}</Alert>}

        <Section
          title={t("builder.info")}
          action={
            editable && (
              <Button size="small" startIcon={<EditRounded />} onClick={() => setInfoOpen(true)}>
                {t("builder.edit")}
              </Button>
            )
          }
        >
          <InfoList
            columns={3}
            items={[
              { label: t("fields.department"), value: tx(service, "department_name") },
              { label: t("fields.completion_days"), value: daysLabel(t, service.completion_days) },
              { label: t("catalog.cost"), value: costLabel(t, service) },
              { label: t("fields.requests"), value: formatNumber(service.request_count) },
              {
                label: t("fields.version"),
                value: service.current_version
                  ? formatNumber(service.current_version)
                  : t("builder.noVersion"),
              },
              { label: t("builder.updatedAt"), value: formatDateTime(service.updated_at) },
            ]}
          />
          <Typography sx={{ mt: 2.5, whiteSpace: "pre-line" }}>{tx(service, "description")}</Typography>
        </Section>

        <TranslationSection service={service} editable={editable} />

        <Card>
          <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
            <ServiceStamps stamps={service.stamps} fee={service.fee ?? 0} />
          </CardContent>
        </Card>

        <Section
          title={t("builder.formFields")}
          hint={t("builder.formFieldsHint")}
          action={
            editable && (
              <Button
                size="small"
                startIcon={<AddRounded />}
                onClick={() => setFieldDialog({ open: true, field: null })}
              >
                {t("builder.addField")}
              </Button>
            )
          }
        >
          {service.form_fields.length ? (
            <List disablePadding>
              {service.form_fields.map((field, index) => (
                <ListItem
                  key={field.id}
                  divider={index < service.form_fields.length - 1}
                  disableGutters
                  secondaryAction={
                    editable && (
                      <Stack direction="row" spacing={0.25}>
                        <Tooltip title={t("builder.moveUp")}>
                          <span>
                            <IconButton
                              size="small"
                              disabled={index === 0 || reorder.isPending}
                              onClick={() => move(index, -1)}
                              aria-label={t("builder.moveUp")}
                            >
                              <ArrowUpwardRounded fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip title={t("builder.moveDown")}>
                          <span>
                            <IconButton
                              size="small"
                              disabled={index === service.form_fields.length - 1 || reorder.isPending}
                              onClick={() => move(index, 1)}
                              aria-label={t("builder.moveDown")}
                            >
                              <ArrowDownwardRounded fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip title={t("builder.editField")}>
                          <IconButton
                            size="small"
                            onClick={() => setFieldDialog({ open: true, field })}
                            aria-label={t("builder.editField")}
                          >
                            <EditRounded fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t("builder.deleteFieldTitle", { label: field.label })}>
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setDeleting({ kind: "field", item: field })}
                            aria-label={t("builder.deleteFieldTitle", { label: field.label })}
                          >
                            <DeleteOutlineRounded fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    )
                  }
                  sx={{ pr: editable ? 18 : 0 }}
                >
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap" }}>
                        <Typography fontWeight={600}>{tx(field, "label")}</Typography>
                        <Chip size="small" label={t(`fieldType.${field.field_type}`)} />
                        <Chip
                          size="small"
                          variant="outlined"
                          label={t(field.is_required ? "builder.required" : "builder.optional")}
                        />
                      </Stack>
                    }
                    secondary={
                      [field.help_text, field.field_type === "LIST" ? joinList(field.options) : ""]
                        .filter(Boolean)
                        .join(" · ") || undefined
                    }
                    sx={{ pr: editable ? 18 : 0 }}
                  />
                </ListItem>
              ))}
            </List>
          ) : (
            <Typography color="text.secondary">{t("builder.noFields")}</Typography>
          )}
        </Section>

        <Section
          title={t("builder.attachments")}
          hint={t("builder.attachmentsHint")}
          action={
            editable && (
              <Button
                size="small"
                startIcon={<AddRounded />}
                onClick={() => setAttachmentDialog({ open: true, attachment: null })}
              >
                {t("builder.addAttachment")}
              </Button>
            )
          }
        >
          {service.required_attachments.length ? (
            <List disablePadding>
              {service.required_attachments.map((attachment, index) => (
                <ListItem
                  key={attachment.id}
                  divider={index < service.required_attachments.length - 1}
                  disableGutters
                  secondaryAction={
                    editable && (
                      <Stack direction="row" spacing={0.25}>
                        <Tooltip title={t("builder.editAttachment")}>
                          <IconButton
                            size="small"
                            onClick={() => setAttachmentDialog({ open: true, attachment })}
                            aria-label={t("builder.editAttachment")}
                          >
                            <EditRounded fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={t("builder.deleteAttachmentTitle", { name: attachment.name })}>
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setDeleting({ kind: "attachment", item: attachment })}
                            aria-label={t("builder.deleteAttachmentTitle", { name: attachment.name })}
                          >
                            <DeleteOutlineRounded fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    )
                  }
                >
                  <ListItemText
                    primary={
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap" }}>
                        <Typography fontWeight={600}>{tx(attachment)}</Typography>
                        {attachment.allowed_types.map((type) => (
                          <Chip key={type} size="small" variant="outlined" label={type} />
                        ))}
                        <Chip size="small" label={t("builder.upToSize", { size: attachment.max_size_mb })} />
                        <Chip
                          size="small"
                          variant="outlined"
                          label={t(attachment.is_required ? "builder.required" : "builder.optional")}
                        />
                      </Stack>
                    }
                    secondary={tx(attachment, "description") || undefined}
                    sx={{ pr: editable ? 10 : 0 }}
                  />
                </ListItem>
              ))}
            </List>
          ) : (
            <Typography color="text.secondary">{t("builder.noAttachments")}</Typography>
          )}
        </Section>
      </Stack>

      {editable && (
        <>
          <ServiceInfoDialog service={service} open={infoOpen} onClose={() => setInfoOpen(false)} />
          <FieldDialog
            service={service}
            field={fieldDialog.field}
            open={fieldDialog.open}
            onClose={() => setFieldDialog({ open: false, field: null })}
          />
          <AttachmentDialog
            service={service}
            attachment={attachmentDialog.attachment}
            open={attachmentDialog.open}
            onClose={() => setAttachmentDialog({ open: false, attachment: null })}
          />
        </>
      )}
      {!isAdmin && (
        <PreviewDialog service={service} open={previewOpen} onClose={() => setPreviewOpen(false)} />
      )}
      <ServiceStatusDialog
        service={service}
        target={statusTarget}
        byAdmin={isAdmin}
        onClose={() => setStatusTarget(null)}
      />
      <ConfirmDialog
        open={!!deleting}
        tone="danger"
        title={
          deleting?.kind === "field"
            ? t("builder.deleteFieldTitle", { label: deleting.item.label })
            : t("builder.deleteAttachmentTitle", {
                name: deleting?.kind === "attachment" ? deleting.item.name : "",
              })
        }
        loading={deleteField.isPending || deleteAttachment.isPending}
        onConfirm={confirmDelete}
        onClose={() => setDeleting(null)}
      >
        <Typography>{t("builder.deleteFieldBody")}</Typography>
      </ConfirmDialog>
    </>
  );
}
