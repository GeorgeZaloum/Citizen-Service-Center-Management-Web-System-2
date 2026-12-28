import AccessTimeRounded from "@mui/icons-material/AccessTimeOutlined";
import PaymentsRounded from "@mui/icons-material/PaymentsOutlined";
import StorefrontRounded from "@mui/icons-material/StorefrontOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useSearchParams } from "react-router-dom";

import type { CatalogService } from "@/api/contracts";
import { EmptyState } from "@/components/common/EmptyState";
import { SearchField } from "@/components/common/SearchField";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import { costLabel, daysLabel } from "@/features/services/format";
import { useCatalog, useCatalogDepartments } from "@/features/services/hooks";
import { useDebounce } from "@/hooks/use-debounce";
import { formatNumber } from "@/lib/format";
import { tx } from "@/lib/data-text";
import { EagleLoader } from "@/components/eagle/EagleLoader";

/** UC-27: the public catalog of active services, grouped by department, with search and a department filter. */
export default function CatalogPage() {
  const { t } = useTranslation("services");
  const { t: tc } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const debouncedSearch = useDebounce(search.trim());
  const departmentId = Number(params.get("department")) || null;
  // One page of up to 100 services: the catalog of one center stays well below that.
  const catalog = useCatalog({ search: debouncedSearch || undefined, page_size: 100 });

  // Every active department, also one without services yet, so a card of the landing page always
  // leads to its department here.
  const departments = useCatalogDepartments().data ?? [];
  const selected = departments.find((department) => department.id === departmentId);

  const services = catalog.data?.items;
  const groups = useMemo(() => {
    const byDepartment = new Map<string, CatalogService[]>();
    for (const service of services ?? []) {
      if (departmentId && service.department_id !== departmentId) continue;
      byDepartment.set(tx(service, "department_name"), [
        ...(byDepartment.get(tx(service, "department_name")) ?? []),
        service,
      ]);
    }
    return [...byDepartment.entries()];
  }, [services, departmentId]);

  const selectDepartment = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("department", String(id));
    else next.delete("department");
    setParams(next, { replace: true });
  };
  const filtered = !!debouncedSearch || !!departmentId;

  let content;
  if (catalog.isError) {
    content = <ErrorState error={catalog.error} onRetry={() => void catalog.refetch()} />;
  } else if (!services) {
    content = (
      <Box sx={{ py: 8, display: "grid", placeItems: "center" }}>
        <EagleLoader size={88} />
      </Box>
    );
  } else if (!groups.length && selected && !debouncedSearch) {
    content = (
      <EmptyState
        icon={<StorefrontRounded fontSize="large" />}
        title={t("catalog.departmentEmptyTitle", { name: selected.name })}
        description={t("catalog.departmentEmptyBody")}
        action={
          <Button variant="outlined" onClick={() => selectDepartment(null)}>
            {t("catalog.allDepartments")}
          </Button>
        }
      />
    );
  } else if (!groups.length) {
    content = (
      <EmptyState
        icon={<StorefrontRounded fontSize="large" />}
        title={t(filtered ? "catalog.emptyTitle" : "catalog.noServicesTitle")}
        description={t(filtered ? "catalog.emptyBody" : "catalog.noServicesBody")}
        action={
          filtered && (
            <Button
              variant="outlined"
              onClick={() => {
                setSearch("");
                setParams(new URLSearchParams(), { replace: true });
              }}
            >
              {tc("actions.clearFilters")}
            </Button>
          )
        }
      />
    );
  } else {
    content = (
      <Stack spacing={4}>
        {groups.map(([department, items]) => (
          <Box component="section" key={department}>
            <Typography variant="h5" component="h2" sx={{ mb: 2 }}>
              {department}
            </Typography>
            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(3, 1fr)" },
              }}
            >
              {items.map((service) => (
                <Card key={service.id} sx={{ display: "flex" }}>
                  <CardActionArea
                    component={RouterLink}
                    to={`/services/${service.id}`}
                    sx={{ alignItems: "stretch", display: "flex" }}
                  >
                    <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1, width: "100%" }}>
                      <Typography variant="h6" component="h3">
                        {tx(service)}
                      </Typography>
                      <Typography
                        color="text.secondary"
                        sx={{
                          flex: 1,
                          display: "-webkit-box",
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {tx(service, "description")}
                      </Typography>
                      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
                        <Chip size="small" icon={<PaymentsRounded />} label={costLabel(t, service)} />
                        <Chip
                          size="small"
                          variant="outlined"
                          icon={<AccessTimeRounded />}
                          label={daysLabel(t, service.completion_days)}
                        />
                      </Stack>
                    </CardContent>
                  </CardActionArea>
                </Card>
              ))}
            </Box>
          </Box>
        ))}
      </Stack>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 } }}>
      <PageHeader title={t("catalog.title")} description={t("catalog.subtitle")} />
      <Stack spacing={2} sx={{ mb: 4 }}>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder={t("catalog.searchPlaceholder")}
          size="medium"
        />
        {departments.length > 1 && (
          <Stack
            direction="row"
            spacing={1}
            sx={{ flexWrap: "wrap", rowGap: 1 }}
            role="group"
            aria-label={t("fields.department")}
          >
            <Chip
              label={t("catalog.allDepartments")}
              color={departmentId ? "default" : "primary"}
              onClick={() => selectDepartment(null)}
            />
            {departments.map((department) => (
              <Chip
                key={department.id}
                label={`${tx(department)} (${formatNumber(department.service_count)})`}
                color={departmentId === department.id ? "primary" : "default"}
                onClick={() => selectDepartment(department.id)}
              />
            ))}
          </Stack>
        )}
        {selected?.description && (
          <Typography color="text.secondary">
            {selected.name}: {selected.description}
          </Typography>
        )}
      </Stack>
      {content}
    </Container>
  );
}
