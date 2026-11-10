import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router-dom";

import { PageHeader } from "@/components/common/PageHeader";
import { useCreateService } from "@/features/services/hooks";
import { toast } from "@/lib/toast";
import { toServiceRequest, useServiceInfoForm } from "@/features/services/service-form";

import { ServiceInfoFields } from "./ServiceInfoForm";

/** UC-20: the service is created as a draft, then its page opens to define its fields and attachments. */
export default function ServiceCreatePage() {
  const { t } = useTranslation("services");
  const { t: tc } = useTranslation();
  const { t: tu } = useTranslation("ui");
  const navigate = useNavigate();
  const create = useCreateService();
  const { form, onServerError } = useServiceInfoForm();

  const onSubmit = form.handleSubmit((values) =>
    create.mutate(toServiceRequest(values), {
      onSuccess: (service) => {
        toast.success(t("builder.created"));
        navigate(`/manager/services/${service.id}`, { replace: true });
      },
      onError: onServerError,
    }),
  );

  return (
    <>
      <PageHeader
        title={t("builder.createTitle")}
        description={t("builder.createSubtitle")}
        breadcrumbs={[{ label: t("nav.services"), to: "/manager/services" }, { label: t("builder.add") }]}
      />
      <Card component="form" noValidate onSubmit={onSubmit} sx={{ maxWidth: 680 }}>
        <CardContent sx={{ p: { xs: 2.5, md: 3.5 } }}>
          <ServiceInfoFields form={form} autoFocus />
          <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mt: 3 }}>
            <Button color="inherit" component={RouterLink} to="/manager/services" disabled={create.isPending}>
              {tc("actions.cancel")}
            </Button>
            <Button type="submit" variant="contained" disabled={create.isPending}>
              {create.isPending ? tu("form.saving") : tc("actions.save")}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </>
  );
}
