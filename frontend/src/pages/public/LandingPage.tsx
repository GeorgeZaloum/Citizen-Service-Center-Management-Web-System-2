import { keyframes } from "@emotion/react";
import AccessTimeRounded from "@mui/icons-material/AccessTimeOutlined";
import AccountBalanceRounded from "@mui/icons-material/AccountBalanceOutlined";
import ArrowBackRounded from "@mui/icons-material/ArrowBackOutlined";
import ApartmentRounded from "@mui/icons-material/ApartmentOutlined";
import BadgeRounded from "@mui/icons-material/BadgeOutlined";
import CheckCircleRounded from "@mui/icons-material/CheckCircleOutlined";
import DirectionsCarRounded from "@mui/icons-material/DirectionsCarOutlined";
import FactCheckRounded from "@mui/icons-material/FactCheckOutlined";
import HowToRegRounded from "@mui/icons-material/HowToRegOutlined";
import LocationOnRounded from "@mui/icons-material/LocationOnOutlined";
import MouseRounded from "@mui/icons-material/MouseOutlined";
import PhoneRounded from "@mui/icons-material/PhoneOutlined";
import PostAddRounded from "@mui/icons-material/PostAddOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Grid from "@mui/material/Grid2";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import { alpha, useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { lazy, Suspense, useMemo, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { palette } from "@/app/theme/tokens";
import { DamascenePattern } from "@/components/common/DamascenePattern";
import { LogoMark } from "@/components/common/Logo";
import { LtrText } from "@/components/common/LtrText";
import { Magnetic } from "@/components/effects/Magnetic";
import { Reveal } from "@/components/effects/Reveal";
import { TiltCard } from "@/components/effects/TiltCard";
import { homeFor, useCurrentUser } from "@/features/auth";
import { useCenterSettings } from "@/features/center-settings/hooks";
import { useCatalogDepartments } from "@/features/services/hooks";
import { usePointerVars, useReducedMotion } from "@/hooks/use-pointer-effects";
import { errorMessage } from "@/lib/error-messages";
import { formatTime } from "@/lib/format";

import { AuthDialogs, type AuthMode } from "./AuthDialogs";

// three.js loads only on this page, and only in browsers with WebGL.
const HeroScene = lazy(() => import("@/components/three/HeroScene"));

const STEP_ICONS = [<HowToRegRounded key="1" />, <PostAddRounded key="2" />, <FactCheckRounded key="3" />];
// The basic departments keep their own icon; a department added later gets a generic one.
function departmentIcon(name: string) {
  if (name.includes("بلدي")) return <AccountBalanceRounded />;
  if (name.includes("مرور")) return <DirectionsCarRounded />;
  if (name.includes("سجل") || name.includes("مدني")) return <BadgeRounded />;
  return <ApartmentRounded />;
}

interface LandingDepartment {
  id: number | null;
  name: string;
  body: string;
  serviceCount: number | null;
}

/** The active departments from the server; the static list of the translation only if it cannot be reached. */
function useLandingDepartments(): LandingDepartment[] | undefined {
  const { t } = useTranslation("ui");
  const query = useCatalogDepartments();
  if (query.data) {
    return query.data.map((department) => ({
      id: department.id,
      name: department.name,
      body: department.description,
      serviceCount: department.service_count,
    }));
  }
  if (!query.isError) return undefined;
  const fallback = t("landing.departments", { returnObjects: true }) as { name: string; body: string }[];
  return fallback.map((department) => ({ ...department, id: null, serviceCount: null }));
}

// The hero keeps the deep green of the identity in both color modes.
const HERO_GOLD = palette.dark.gold.main;
const HERO_CREAM = palette.light.background.default;

const rise = keyframes`
  from { opacity: 0; transform: translateY(28px); filter: blur(6px); }
  to { opacity: 1; transform: none; filter: none; }
`;
const shimmer = keyframes`
  from { background-position: 200% 50%; }
  to { background-position: -200% 50%; }
`;
const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 ${alpha(HERO_GOLD, 0.7)}; }
  70% { box-shadow: 0 0 0 10px ${alpha(HERO_GOLD, 0)}; }
  100% { box-shadow: 0 0 0 0 ${alpha(HERO_GOLD, 0)}; }
`;
const drift = keyframes`
  0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
  50% { transform: translate3d(4%, -6%, 0) scale(1.15); }
`;
const bob = keyframes`
  0%, 100% { transform: translate(-50%, 0); opacity: 0.9; }
  50% { transform: translate(-50%, 8px); opacity: 0.5; }
`;
const flow = keyframes`
  from { background-position: 0 0; }
  to { background-position: 0 -64px; }
`;
const dash = keyframes`
  to { background-position: -200% 0; }
`;

function hasWebGL(): boolean {
  if (typeof window === "undefined" || /jsdom/i.test(navigator.userAgent)) return false;
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function entrance(order: number) {
  return { animation: `${rise} 900ms ${150 + order * 120}ms cubic-bezier(0.2, 0, 0, 1) both` };
}

function SectionTitle({
  id,
  kicker,
  title,
  note,
}: {
  id: string;
  kicker: string;
  title: string;
  note?: string;
}) {
  return (
    <Reveal sx={{ textAlign: "center", mb: { xs: 4, md: 6 } }}>
      <Typography
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 1,
          color: "gold.text",
          fontWeight: 700,
          mb: 1,
          "&::before, &::after": {
            content: '""',
            width: 28,
            height: 2,
            borderRadius: 1,
            bgcolor: "gold.main",
          },
        }}
      >
        {kicker}
      </Typography>
      <Typography id={id} variant="h2" sx={{ fontSize: { xs: "1.75rem", md: "2.4rem" } }}>
        {title}
      </Typography>
      {note && (
        <Typography color="text.secondary" sx={{ mt: 1.5 }}>
          {note}
        </Typography>
      )}
    </Reveal>
  );
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <Box sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
      <Box
        data-depth="20"
        sx={{
          width: 40,
          height: 40,
          borderRadius: "12px",
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          color: "gold.text",
          bgcolor: "gold.soft",
        }}
        aria-hidden="true"
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" color="text.secondary">
          {label}
        </Typography>
        <Typography fontWeight={600} sx={{ overflowWrap: "anywhere" }}>
          {value}
        </Typography>
      </Box>
    </Box>
  );
}

/** Center information from GET /center-settings/ (UC-19 shows it to visitors). */
function CenterInfoCard() {
  const { t } = useTranslation("ui");
  const { data, isPending, isError, error } = useCenterSettings();
  return (
    <TiltCard
      max={4}
      lift={8}
      sx={(theme) => ({
        borderRadius: "24px",
        bgcolor: alpha(theme.palette.background.paper, theme.palette.mode === "light" ? 0.86 : 0.78),
        backdropFilter: "blur(18px) saturate(1.4)",
        border: `1px solid ${alpha(theme.palette.gold.main, 0.35)}`,
        boxShadow: `0 30px 80px ${alpha("#04140C", theme.palette.mode === "light" ? 0.22 : 0.6)}`,
        p: { xs: 2.5, md: 3.5 },
        overflow: "hidden",
      })}
    >
      <Box
        aria-hidden="true"
        sx={(theme) => ({
          position: "absolute",
          insetInline: 0,
          top: 0,
          height: 4,
          background: `linear-gradient(90deg, ${theme.palette.primary.main}, ${theme.palette.gold.main}, ${theme.palette.primary.main})`,
          backgroundSize: "200% 100%",
          animation: `${dash} 6s linear infinite`,
        })}
      />
      {isError ? (
        <Alert severity="warning">{errorMessage(error)}</Alert>
      ) : isPending ? (
        <Stack spacing={1.5} aria-label={t("landing.loadingCenter")}>
          <Skeleton width="40%" height={32} />
          <Skeleton width="90%" />
          <Skeleton width="70%" />
        </Stack>
      ) : (
        <Grid container spacing={{ xs: 2.5, md: 3 }} alignItems="center">
          <Grid size={{ xs: 12, md: 3 }}>
            <Typography variant="overline" sx={{ color: "gold.text", fontWeight: 700, letterSpacing: 0 }}>
              {t("landing.centerInfo")}
            </Typography>
            <Typography variant="h4" component="h2" data-depth="20">
              {data.name}
            </Typography>
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <InfoRow icon={<LocationOnRounded />} label={t("landing.address")} value={data.address} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <InfoRow
              icon={<PhoneRounded />}
              label={t("landing.phones")}
              value={<LtrText>{data.contact_phones}</LtrText>}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4, md: 3 }}>
            <InfoRow
              icon={<AccessTimeRounded />}
              label={t("landing.hours")}
              value={t("landing.hoursValue", {
                start: formatTime(data.work_start),
                end: formatTime(data.work_end),
              })}
            />
          </Grid>
        </Grid>
      )}
    </TiltCard>
  );
}

function Hero({ actions }: { actions: ReactNode }) {
  const { t } = useTranslation("ui");
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const webgl = useMemo(hasWebGL, []);
  const hero = useRef<HTMLElement>(null);
  usePointerVars(hero);
  const highlights = t("landing.highlights", { returnObjects: true }) as string[];
  const departments = useLandingDepartments();
  const fallbackNames = t("landing.departments", { returnObjects: true }) as { name: string }[];
  // The scene rebuilds its labels only when the names change, not on every render.
  const labelKey = (departments ?? fallbackNames).map((department) => department.name).join("|");
  const labels = useMemo(() => labelKey.split("|"), [labelKey]);
  const light = theme.palette.mode === "light";

  return (
    <Box
      component="section"
      ref={hero}
      aria-labelledby="hero-title"
      sx={{
        "--mx": "50%",
        "--my": "40%",
        "--px": "0",
        "--py": "0",
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        color: HERO_CREAM,
        minHeight: { md: "calc(100vh - 64px)" },
        display: "flex",
        alignItems: "center",
        pt: { xs: "340px", md: 10 },
        pb: { xs: 14, md: 18 },
        clipPath: { md: "ellipse(150% 100% at 50% 0%)" },
        background: light
          ? "radial-gradient(900px 600px at 25% 40%, #13774E 0%, transparent 65%), linear-gradient(160deg, #0A5134 0%, #073F28 45%, #04261A 100%)"
          : "radial-gradient(900px 600px at 25% 40%, #0F5A3B 0%, transparent 65%), linear-gradient(160deg, #0A3826 0%, #062A1C 45%, #030F09 100%)",
      }}
    >
      {/* Moving light blobs */}
      {[
        { color: alpha(HERO_GOLD, 0.28), size: 520, top: "-10%", left: "55%", delay: 0 },
        { color: alpha("#2E9D6B", 0.35), size: 620, top: "45%", left: "-10%", delay: -6 },
        { color: alpha(HERO_GOLD, 0.16), size: 380, top: "60%", left: "70%", delay: -11 },
      ].map((blob) => (
        <Box
          key={blob.delay}
          aria-hidden="true"
          sx={{
            position: "absolute",
            zIndex: -1,
            width: blob.size,
            height: blob.size,
            top: blob.top,
            left: blob.left,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${blob.color}, transparent 70%)`,
            filter: "blur(30px)",
            animation: `${drift} 16s ${blob.delay}s ease-in-out infinite`,
          }}
        />
      ))}
      {/* The pattern is faint everywhere and bright around the pointer */}
      <DamascenePattern opacity={0.06} sx={{ zIndex: -1, filter: "brightness(4)" }} />
      <DamascenePattern
        opacity={0.5}
        sx={{
          zIndex: -1,
          filter: "brightness(4) sepia(1) saturate(3) hue-rotate(5deg)",
          maskImage: "radial-gradient(260px circle at var(--mx) var(--my), #000 0%, transparent 70%)",
          WebkitMaskImage: "radial-gradient(260px circle at var(--mx) var(--my), #000 0%, transparent 70%)",
        }}
      />
      <Box
        aria-hidden="true"
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: -1,
          pointerEvents: "none",
          background: `radial-gradient(500px circle at var(--mx) var(--my), ${alpha(HERO_GOLD, 0.14)}, transparent 60%)`,
        }}
      />

      {/* 3D scene */}
      <Box
        aria-hidden="true"
        sx={{ position: "absolute", insetInline: 0, top: 0, height: { xs: 380, md: "100%" }, zIndex: 0 }}
      >
        {webgl ? (
          <Suspense fallback={null}>
            <HeroScene labels={labels} reducedMotion={reducedMotion} />
          </Suspense>
        ) : (
          <Box
            sx={{
              position: "absolute",
              top: "50%",
              left: { xs: "50%", md: "25%" },
              transform: "translate(-50%, -50%)",
              filter: `drop-shadow(0 30px 60px ${alpha("#000", 0.45)})`,
            }}
          >
            <LogoMark size={220} />
          </Box>
        )}
      </Box>

      <Container maxWidth="lg" sx={{ position: "relative", zIndex: 1, pointerEvents: "none" }}>
        <Grid container>
          <Grid size={{ xs: 12, md: 6 }} sx={{ pointerEvents: "auto" }}>
            <Box
              sx={{
                ...entrance(0),
                display: "inline-flex",
                alignItems: "center",
                gap: 1.25,
                px: 2,
                py: 0.75,
                mb: 3,
                borderRadius: 999,
                border: `1px solid ${alpha(HERO_GOLD, 0.45)}`,
                bgcolor: alpha(HERO_CREAM, 0.06),
                backdropFilter: "blur(10px)",
                fontWeight: 600,
                fontSize: "0.9rem",
              }}
            >
              <Box
                component="span"
                sx={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  bgcolor: HERO_GOLD,
                  animation: `${pulse} 2s infinite`,
                }}
              />
              {t("landing.heroBadge")}
            </Box>
            <Typography
              id="hero-title"
              variant="h1"
              sx={{
                color: "inherit",
                fontSize: { xs: "2.2rem", sm: "2.8rem", md: "3.6rem" },
                lineHeight: 1.25,
                mb: 3,
                textShadow: `0 10px 40px ${alpha("#000", 0.35)}`,
              }}
            >
              <Box component="span" sx={{ display: "block", ...entrance(1) }}>
                {t("landing.heroTitleLead")}
              </Box>
              <Box
                component="span"
                sx={{
                  display: "inline-block",
                  background: `linear-gradient(90deg, ${HERO_GOLD} 0%, #F3DFA6 25%, ${HERO_GOLD} 50%, #F3DFA6 75%, ${HERO_GOLD} 100%)`,
                  backgroundSize: "200% 100%",
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  color: "transparent",
                  textShadow: "none",
                  animation: `${rise} 900ms 390ms cubic-bezier(0.2, 0, 0, 1) both, ${shimmer} 8s linear infinite`,
                }}
              >
                {t("landing.heroTitleAccent")}
              </Box>
            </Typography>
            <Typography
              sx={{
                ...entrance(3),
                fontSize: { md: "1.15rem" },
                mb: 4,
                maxWidth: 560,
                color: alpha(HERO_CREAM, 0.82),
              }}
            >
              {t("landing.heroBody")}
            </Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ ...entrance(4), mb: 5 }}>
              {actions}
            </Stack>
            <Box sx={{ ...entrance(5), display: "flex", flexWrap: "wrap", gap: 1.25 }}>
              {highlights.map((highlight, index) => (
                <Box
                  key={highlight}
                  sx={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 1,
                    px: 1.75,
                    py: 1,
                    borderRadius: "14px",
                    fontSize: "0.88rem",
                    fontWeight: 500,
                    bgcolor: alpha(HERO_CREAM, 0.07),
                    border: `1px solid ${alpha(HERO_CREAM, 0.14)}`,
                    backdropFilter: "blur(12px)",
                    transform: `translate3d(calc(var(--px) * ${(index + 1) * -6}px), calc(var(--py) * ${(index + 1) * -5}px), 0)`,
                    transition: "transform 600ms cubic-bezier(0.2, 0, 0, 1), border-color 300ms",
                    "&:hover": { borderColor: alpha(HERO_GOLD, 0.6) },
                  }}
                >
                  <CheckCircleRounded sx={{ fontSize: 18, color: HERO_GOLD }} aria-hidden="true" />
                  {highlight}
                </Box>
              ))}
            </Box>
          </Grid>
        </Grid>
      </Container>

      {webgl && !reducedMotion && (
        <Typography
          variant="caption"
          aria-hidden="true"
          sx={{
            position: "absolute",
            bottom: 128,
            left: "25%",
            alignItems: "center",
            gap: 0.75,
            color: alpha(HERO_CREAM, 0.6),
            animation: `${bob} 2.4s ease-in-out infinite`,
            "&&": { display: { xs: "none", md: "inline-flex" } },
          }}
        >
          <MouseRounded fontSize="small" />
          {t("landing.sceneHint")}
        </Typography>
      )}
    </Box>
  );
}

export default function LandingPage({ authMode = null }: { authMode?: AuthMode | null }) {
  const { t } = useTranslation("ui");
  const { t: tc } = useTranslation();
  const theme = useTheme();
  const user = useCurrentUser();
  const steps = t("landing.steps", { returnObjects: true }) as { title: string; body: string }[];
  const { t: ts } = useTranslation("services");
  const departments = useLandingDepartments();

  const goldButton = {
    bgcolor: HERO_GOLD,
    color: palette.light.gold.contrastText,
    boxShadow: `0 10px 30px ${alpha(HERO_GOLD, 0.35)}`,
    "&:hover": { bgcolor: "#E3C27A", boxShadow: `0 14px 40px ${alpha(HERO_GOLD, 0.5)}` },
  };
  const ghostButton = {
    color: HERO_CREAM,
    borderColor: alpha(HERO_CREAM, 0.45),
    backdropFilter: "blur(8px)",
    "&:hover": { borderColor: HERO_CREAM, bgcolor: alpha(HERO_CREAM, 0.08) },
  };

  const heroActions = user ? (
    <Magnetic>
      <Button
        variant="contained"
        size="large"
        component={RouterLink}
        to={homeFor(user)}
        endIcon={<ArrowBackRounded />}
        sx={goldButton}
      >
        {tc("nav.home")}
      </Button>
    </Magnetic>
  ) : (
    <>
      <Magnetic>
        <Button variant="contained" size="large" component={RouterLink} to="/register" sx={goldButton}>
          {tc("actions.register")}
        </Button>
      </Magnetic>
      <Magnetic>
        <Button variant="outlined" size="large" component={RouterLink} to="/login" sx={ghostButton}>
          {tc("actions.login")}
        </Button>
      </Magnetic>
    </>
  );

  return (
    <>
      <Hero actions={heroActions} />

      <Container maxWidth="lg" sx={{ position: "relative", zIndex: 2, mt: { xs: -8, md: -12 } }}>
        <Reveal>
          <CenterInfoCard />
        </Reveal>
      </Container>

      {/* How it works */}
      <Container component="section" maxWidth="lg" sx={{ py: { xs: 8, md: 12 } }} aria-labelledby="how-title">
        <SectionTitle id="how-title" kicker={t("landing.howKicker")} title={t("landing.howTitle")} />
        <Box sx={{ position: "relative" }}>
          <Box
            aria-hidden="true"
            sx={{
              display: { xs: "none", md: "block" },
              position: "absolute",
              top: 72,
              insetInline: "16%",
              height: 2,
              background: `linear-gradient(90deg, transparent 0 40%, ${theme.palette.gold.main} 40% 60%, transparent 60% 100%), repeating-linear-gradient(90deg, ${theme.palette.divider} 0 8px, transparent 8px 16px)`,
              backgroundSize: "200% 100%, auto",
              animation: `${dash} 4s linear infinite`,
            }}
          />
          <Grid container spacing={3}>
            {steps.map((step, index) => (
              <Grid key={step.title} size={{ xs: 12, md: 4 }}>
                <Reveal delay={index * 140} sx={{ height: "100%" }}>
                  <TiltCard
                    sx={{
                      p: 3.5,
                      borderRadius: "24px",
                      bgcolor: "background.paper",
                      border: 1,
                      borderColor: "divider",
                      boxShadow: theme.customShadows.soft,
                      overflow: "hidden",
                      "&:hover": {
                        boxShadow: `0 30px 60px ${alpha(theme.palette.primary.main, 0.18)}`,
                        borderColor: alpha(theme.palette.gold.main, 0.5),
                      },
                    }}
                  >
                    <Box
                      data-depth="40"
                      aria-hidden="true"
                      sx={{
                        width: 64,
                        height: 64,
                        mb: 3,
                        borderRadius: "18px",
                        display: "grid",
                        placeItems: "center",
                        color: "#fff",
                        background: `linear-gradient(145deg, ${theme.palette.primary.light}, ${theme.palette.primary.dark})`,
                        boxShadow: `0 14px 28px ${alpha(theme.palette.primary.main, 0.35)}, inset 0 1px 0 ${alpha("#fff", 0.35)}`,
                        position: "relative",
                        "& svg": { fontSize: 30 },
                      }}
                    >
                      {STEP_ICONS[index]}
                    </Box>
                    <Typography variant="h5" component="h3" sx={{ mb: 1, fontWeight: 700 }} data-depth="20">
                      {step.title}
                    </Typography>
                    <Typography color="text.secondary">{step.body}</Typography>
                  </TiltCard>
                </Reveal>
              </Grid>
            ))}
          </Grid>
        </Box>
      </Container>

      {/* Departments: every active department, each card opens its services in the catalog */}
      <Box
        component="section"
        aria-labelledby="departments-title"
        sx={{
          position: "relative",
          overflow: "hidden",
          bgcolor: "background.paper",
          borderBlock: 1,
          borderColor: "divider",
        }}
      >
        {/* A receding 3D floor of grid lines */}
        <Box
          aria-hidden="true"
          sx={{ position: "absolute", inset: 0, perspective: "600px", pointerEvents: "none" }}
        >
          <Box
            sx={{
              position: "absolute",
              left: "-50%",
              right: "-50%",
              bottom: "-30%",
              height: "90%",
              transform: "rotateX(70deg)",
              transformOrigin: "50% 100%",
              backgroundImage: `linear-gradient(${alpha(theme.palette.primary.main, 0.14)} 1px, transparent 1px), linear-gradient(90deg, ${alpha(theme.palette.primary.main, 0.14)} 1px, transparent 1px)`,
              backgroundSize: "64px 64px",
              animation: `${flow} 3s linear infinite`,
              maskImage: "linear-gradient(to top, #000 10%, transparent 85%)",
              WebkitMaskImage: "linear-gradient(to top, #000 10%, transparent 85%)",
            }}
          />
        </Box>
        <Container maxWidth="lg" sx={{ position: "relative", py: { xs: 8, md: 12 } }}>
          <SectionTitle
            id="departments-title"
            kicker={t("landing.departmentsKicker")}
            title={t("landing.departmentsTitle")}
            note={ts("landing.departmentsNote")}
          />
          <Grid container spacing={3}>
            {!departments &&
              [0, 1, 2].map((index) => (
                <Grid key={index} size={{ xs: 12, sm: 6, md: 4 }}>
                  <Skeleton variant="rounded" height={260} sx={{ borderRadius: "24px" }} />
                </Grid>
              ))}
            {departments?.map((department, index) => (
              <Grid key={department.id ?? department.name} size={{ xs: 12, sm: 6, md: 4 }}>
                <Reveal delay={Math.min(index, 5) * 140} sx={{ height: "100%" }}>
                  <Box
                    component={RouterLink}
                    to={department.id ? `/services?department=${department.id}` : "/services"}
                    aria-label={ts("landing.openDepartment", { name: department.name })}
                    sx={{
                      display: "block",
                      height: "100%",
                      color: "inherit",
                      textDecoration: "none",
                      borderRadius: "24px",
                      "&:focus-visible": {
                        outline: `3px solid ${theme.palette.gold.main}`,
                        outlineOffset: 4,
                      },
                    }}
                  >
                    <TiltCard
                      max={14}
                      sx={{
                        p: 3.5,
                        borderRadius: "24px",
                        bgcolor: alpha(theme.palette.background.default, 0.85),
                        backdropFilter: "blur(10px)",
                        border: 1,
                        borderColor: alpha(theme.palette.gold.main, 0.3),
                        boxShadow: theme.customShadows.soft,
                        "&:hover": {
                          borderColor: theme.palette.gold.main,
                          boxShadow: `0 30px 60px ${alpha(theme.palette.primary.main, 0.2)}`,
                        },
                      }}
                    >
                      <Box
                        data-depth="60"
                        aria-hidden="true"
                        sx={{
                          width: 72,
                          height: 72,
                          mb: 3,
                          position: "relative",
                          borderRadius: "22px",
                          display: "grid",
                          placeItems: "center",
                          color: palette.light.gold.contrastText,
                          background: `linear-gradient(145deg, #F3DFA6, ${palette.light.gold.main} 55%, ${palette.light.gold.text})`,
                          boxShadow: `0 6px 0 ${palette.light.gold.text}, 0 22px 36px ${alpha(palette.light.gold.text, 0.35)}`,
                          "& svg": { fontSize: 34 },
                        }}
                      >
                        {departmentIcon(department.name)}
                      </Box>
                      <Typography variant="h4" component="h3" sx={{ mb: 1 }} data-depth="40">
                        {department.name}
                      </Typography>
                      <Typography color="text.secondary" data-depth="20">
                        {department.body}
                      </Typography>
                      <Stack
                        direction="row"
                        sx={{ mt: 2.5, alignItems: "center", justifyContent: "space-between", gap: 1 }}
                        data-depth="30"
                      >
                        <Typography variant="body2" sx={{ fontWeight: 600, color: "primary.main" }}>
                          {department.serviceCount === null
                            ? ts("landing.viewServices")
                            : department.serviceCount
                              ? ts("landing.serviceCount", { count: department.serviceCount })
                              : ts("landing.noServicesYet")}
                        </Typography>
                        <ArrowBackRounded fontSize="small" sx={{ color: "primary.main" }} />
                      </Stack>
                    </TiltCard>
                  </Box>
                </Reveal>
              </Grid>
            ))}
          </Grid>
        </Container>
      </Box>

      {/* Call to action */}
      <Container maxWidth="lg" sx={{ py: { xs: 8, md: 12 } }}>
        <Reveal>
          <TiltCard
            max={5}
            lift={10}
            sx={{
              borderRadius: "32px",
              p: { xs: 4, md: 6 },
              overflow: "hidden",
              color: HERO_CREAM,
              background: `radial-gradient(600px 300px at 15% 20%, ${alpha(HERO_GOLD, 0.25)}, transparent 70%), linear-gradient(135deg, #0A5134, #04261A)`,
              boxShadow: `0 40px 80px ${alpha("#04261A", theme.palette.mode === "light" ? 0.35 : 0.7)}`,
              display: "flex",
              flexDirection: { xs: "column", md: "row" },
              alignItems: { md: "center" },
              justifyContent: "space-between",
              gap: 4,
            }}
          >
            <DamascenePattern opacity={0.08} sx={{ filter: "brightness(4)" }} />
            <Box sx={{ position: "relative" }} data-depth="40">
              <Typography
                variant="h2"
                sx={{ color: "inherit", mb: 1, fontSize: { xs: "1.8rem", md: "2.4rem" } }}
              >
                {t("landing.ctaTitle")}
              </Typography>
              <Typography sx={{ color: alpha(HERO_CREAM, 0.82), fontSize: "1.05rem" }}>
                {t("landing.ctaBody")}
              </Typography>
            </Box>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              alignItems={{ sm: "center" }}
              sx={{ position: "relative", flexShrink: 0 }}
              data-depth="60"
            >
              <Box
                aria-hidden="true"
                sx={{
                  display: { xs: "none", lg: "block" },
                  ml: 3,
                  filter: `drop-shadow(0 20px 30px ${alpha("#000", 0.4)})`,
                }}
              >
                <LogoMark size={88} />
              </Box>
              {user ? (
                <Button
                  variant="contained"
                  size="large"
                  component={RouterLink}
                  to={homeFor(user)}
                  sx={goldButton}
                >
                  {tc("nav.home")}
                </Button>
              ) : (
                <>
                  <Button
                    variant="contained"
                    size="large"
                    component={RouterLink}
                    to="/register"
                    sx={goldButton}
                  >
                    {tc("actions.register")}
                  </Button>
                  <Button variant="outlined" size="large" component={RouterLink} to="/login" sx={ghostButton}>
                    {tc("actions.login")}
                  </Button>
                </>
              )}
            </Stack>
          </TiltCard>
        </Reveal>
      </Container>

      <AuthDialogs mode={user ? null : authMode} />
    </>
  );
}
