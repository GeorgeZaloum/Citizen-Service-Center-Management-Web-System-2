import AccessTimeRounded from "@mui/icons-material/AccessTimeRounded";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import LocationOnRounded from "@mui/icons-material/LocationOnRounded";
import PhoneRounded from "@mui/icons-material/PhoneRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Grid from "@mui/material/Grid2";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import { alpha } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { palette } from "@/app/theme/tokens";
import { DamascenePattern } from "@/components/common/DamascenePattern";
import { LogoMark } from "@/components/common/Logo";
import { LtrText } from "@/components/common/LtrText";
import { homeFor, useAuthStore } from "@/features/auth";
import { useCenterSettings } from "@/features/center-settings/hooks";
import { useCatalogDepartments } from "@/features/services/hooks";
import { formatTime } from "@/lib/format";

// The footer keeps the deep green of the hero in both color modes.
const CREAM = palette.light.background.default;
const GOLD = palette.light.gold.main;
const MAX_DEPARTMENTS = 6;

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="nav" aria-label={title}>
      <Typography
        component="h2"
        sx={{ fontWeight: 700, fontSize: "1rem", color: CREAM, mb: 2.5, position: "relative", pb: 1.25 }}
      >
        {title}
        <Box
          aria-hidden="true"
          sx={{ position: "absolute", bottom: 0, insetInlineStart: 0, width: 32, height: 2, bgcolor: GOLD }}
        />
      </Typography>
      <Stack component="ul" spacing={1.25} sx={{ listStyle: "none", m: 0, p: 0 }}>
        {children}
      </Stack>
    </Box>
  );
}

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li>
      <Link
        component={RouterLink}
        to={to}
        underline="none"
        sx={{
          color: alpha(CREAM, 0.72),
          transition: "color .2s, padding .2s",
          "&:hover, &:focus-visible": { color: GOLD, paddingInlineStart: 0.5 },
        }}
      >
        {children}
      </Link>
    </li>
  );
}

function ContactRow({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Stack
      component="li"
      direction="row"
      spacing={1.25}
      sx={{ alignItems: "flex-start", color: alpha(CREAM, 0.72) }}
    >
      <Box sx={{ color: GOLD, display: "flex", mt: 0.25, "& svg": { fontSize: 20 } }}>{icon}</Box>
      <Box sx={{ minWidth: 0 }}>{children}</Box>
    </Stack>
  );
}

/** Footer of the public pages: the center, quick links, its departments and how to reach it. */
export function SiteFooter() {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const settings = useCenterSettings().data;
  const departments = useCatalogDepartments().data;
  const year = new Date().getFullYear();

  return (
    <Box
      component="footer"
      sx={{
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        color: CREAM,
        background: "linear-gradient(160deg, #0A5134 0%, #073F28 45%, #04261A 100%)",
        borderTop: `3px solid ${GOLD}`,
      }}
    >
      <DamascenePattern opacity={0.05} sx={{ zIndex: -1 }} />
      <Container maxWidth="lg" sx={{ pt: { xs: 6, md: 8 }, pb: 4 }}>
        <Grid container spacing={{ xs: 5, md: 4 }}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: 2 }}>
              <LogoMark size={44} />
              <Typography component="p" sx={{ fontWeight: 700, fontSize: "1.2rem", color: CREAM }}>
                {settings?.name || t("app.name")}
              </Typography>
            </Stack>
            <Typography sx={{ color: alpha(CREAM, 0.72), mb: 3, maxWidth: 360 }}>
              {t("footer.about")}
            </Typography>
            <Button
              component={RouterLink}
              to="/services"
              variant="contained"
              endIcon={<ArrowBackRounded />}
              sx={{
                bgcolor: GOLD,
                color: palette.light.gold.contrastText,
                "&:hover": { bgcolor: "#E3C27A" },
              }}
            >
              {t("footer.browse")}
            </Button>
          </Grid>

          <Grid size={{ xs: 6, md: 2 }}>
            <Column title={t("footer.quickLinks")}>
              <FooterLink to="/">{t("nav.home")}</FooterLink>
              <FooterLink to="/services">{t("nav.catalog", { ns: "services" })}</FooterLink>
              {user ? (
                <FooterLink to={homeFor(user)}>{t("footer.myAccount")}</FooterLink>
              ) : (
                <>
                  <FooterLink to="/login">{t("actions.login")}</FooterLink>
                  <FooterLink to="/register">{t("actions.register")}</FooterLink>
                </>
              )}
            </Column>
          </Grid>

          <Grid size={{ xs: 6, md: 2.5 }}>
            <Column title={t("footer.departments")}>
              {departments
                ? departments.slice(0, MAX_DEPARTMENTS).map((department) => (
                    <FooterLink key={department.id} to={`/services?department=${department.id}`}>
                      {department.name}
                    </FooterLink>
                  ))
                : [0, 1, 2].map((index) => (
                    <li key={index}>
                      <Skeleton width="70%" sx={{ bgcolor: alpha(CREAM, 0.12) }} />
                    </li>
                  ))}
              {departments && departments.length > MAX_DEPARTMENTS && (
                <FooterLink to="/services">{t("footer.allDepartments")}</FooterLink>
              )}
            </Column>
          </Grid>

          <Grid size={{ xs: 12, md: 3.5 }}>
            <Column title={t("footer.contact")}>
              {settings ? (
                <>
                  {settings.address && (
                    <ContactRow icon={<LocationOnRounded />}>{settings.address}</ContactRow>
                  )}
                  {settings.contact_phones && (
                    <ContactRow icon={<PhoneRounded />}>
                      {/* One number per line, never broken in the middle */}
                      {settings.contact_phones.split(/\s*[-–,،/]\s+|\s+[-–,،/]\s*/).map((phone) => (
                        <Box key={phone} sx={{ whiteSpace: "nowrap" }}>
                          <LtrText>{phone}</LtrText>
                        </Box>
                      ))}
                    </ContactRow>
                  )}
                  <ContactRow icon={<AccessTimeRounded />}>
                    {t("footer.hours", {
                      start: formatTime(settings.work_start),
                      end: formatTime(settings.work_end),
                    })}
                  </ContactRow>
                </>
              ) : (
                [0, 1, 2].map((index) => (
                  <li key={index}>
                    <Skeleton width="85%" sx={{ bgcolor: alpha(CREAM, 0.12) }} />
                  </li>
                ))
              )}
            </Column>
          </Grid>
        </Grid>

        <Box
          sx={{
            mt: { xs: 5, md: 7 },
            pt: 3,
            borderTop: `1px solid ${alpha(CREAM, 0.14)}`,
            display: "flex",
            flexWrap: "wrap",
            gap: 1.5,
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Typography variant="body2" sx={{ color: alpha(CREAM, 0.6) }}>
            {t("footer.copyright", { year, name: settings?.name || t("app.name") })}
          </Typography>
          <Typography variant="body2" sx={{ color: alpha(CREAM, 0.6) }}>
            {t("footer.motto")}
          </Typography>
        </Box>
      </Container>
    </Box>
  );
}
