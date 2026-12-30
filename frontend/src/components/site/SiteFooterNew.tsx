import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { EagleMark } from "@/components/eagle/EagleMark";
import { useCenterSettings } from "@/features/center-settings/hooks";
import { useCatalogDepartments } from "@/features/services/hooks";
import { tx } from "@/lib/data-text";

// The footer of the public site: the center's information (from its settings), every department
// (from the catalog: a new department appears here by itself), and the links.

export function SiteFooterNew() {
  const { t, i18n } = useTranslation("landing");
  const center = useCenterSettings().data;
  const departments = useCatalogDepartments().data;

  const heading = {
    fontFamily: "Alexandria",
    fontWeight: 700,
    fontSize: "1rem",
    color: "#E8CF95",
    mb: 2,
  } as const;
  const link = {
    color: "#B9C4BC",
    textDecoration: "none",
    fontSize: "0.92rem",
    "&:hover, &:focus-visible": { color: "#F2ECDD", textDecoration: "underline" },
  } as const;

  return (
    <Box
      component="footer"
      sx={{ bgcolor: "#03110D", color: "#B9C4BC", borderTop: "1px solid rgba(201,174,115,0.25)" }}
    >
      <Box
        sx={{
          maxWidth: 1360,
          mx: "auto",
          px: { xs: 2.5, md: 6 },
          py: { xs: 7, md: 9 },
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.4fr 1fr 1fr 1fr" },
          gap: 5,
        }}
      >
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2 }}>
            <EagleMark size={46} />
            <Box>
              <Typography sx={{ fontFamily: "Alexandria", fontWeight: 700, color: "#F2ECDD" }}>
                {tx(center) || t("header.centerName")}
              </Typography>
              <Typography sx={{ fontSize: "0.8rem" }}>{t("footer.country")}</Typography>
            </Box>
          </Box>
          <Typography sx={{ lineHeight: 1.9, fontSize: "0.92rem", maxWidth: 360 }}>
            {center ? tx(center, "about") : null}
          </Typography>
        </Box>
        <Box>
          <Typography component="h2" sx={heading}>
            {t("footer.contact")}
          </Typography>
          <Box
            component="dl"
            sx={{
              m: 0,
              display: "grid",
              gap: 1.25,
              fontSize: "0.92rem",
              "& dt": { color: "#8FA097", fontSize: "0.78rem" },
              "& dd": { m: 0, color: "#F2ECDD" },
            }}
          >
            <div>
              <dt>{t("footer.address")}</dt>
              <dd>{tx(center, "address") || "—"}</dd>
            </div>
            <div>
              <dt>{t("footer.phone")}</dt>
              <dd dir="ltr" style={{ textAlign: i18n.language === "en" ? "left" : "right" }}>
                {center?.contact_phones ?? "—"}
              </dd>
            </div>
            <div>
              <dt>{t("footer.hours")}</dt>
              <dd>{center ? `${center.work_start.slice(0, 5)} – ${center.work_end.slice(0, 5)}` : "—"}</dd>
            </div>
          </Box>
        </Box>
        <Box>
          <Typography component="h2" sx={heading}>
            {t("footer.departments")}
          </Typography>
          <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1 }}>
            {(departments ?? []).map((department) => (
              <li key={department.id}>
                <Link component={RouterLink} to={`/services?department=${department.id}`} sx={link}>
                  {tx(department)}
                  {!department.available && t("footer.unavailable")}
                </Link>
              </li>
            ))}
          </Box>
        </Box>
        <Box>
          <Typography component="h2" sx={heading}>
            {t("footer.links")}
          </Typography>
          <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1 }}>
            {[
              [t("footer.catalog"), "/services"],
              [t("footer.governorates"), "/#governorates"],
              [t("footer.services"), "/#services-intro"],
              [t("footer.track"), "/#track"],
              [t("footer.register"), "/register"],
            ].map(([label, to]) => (
              <li key={to}>
                <Link component={RouterLink} to={to} sx={link}>
                  {label}
                </Link>
              </li>
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
