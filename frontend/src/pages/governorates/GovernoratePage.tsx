import { useTheme } from "@mui/material/styles";
import ArrowBackRounded from "@mui/icons-material/ArrowBackOutlined";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useParams } from "react-router-dom";

import { useColorArea } from "@/app/theme/ColorModeProvider";
import { EagleMark } from "@/components/eagle/EagleMark";
import { SiteFooterNew } from "@/components/site/SiteFooterNew";
import { SiteHeader } from "@/components/site/SiteHeader";
import { useGovernorate } from "@/features/regions";
import { usePlaceNames } from "@/features/regions/use-place-names";
import { gsap, useGsap } from "@/lib/motion";
import { isEnglish, tx, txPairs } from "@/lib/data-text";
import { serverAsset } from "@/app/native/app-target";

// A governorate's article, opened from its feather. First version (F1): the photo,
// the article and the landmarks, and the neighbouring feathers. F2 deepens the layout.

export default function GovernoratePage() {
  useColorArea("public");
  const { slug = "" } = useParams();
  const { data: governorate, isPending, isError } = useGovernorate(slug);
  const { t, i18n } = useTranslation("landing");
  const english = i18n.language === "en";
  const rtl = useTheme().direction === "rtl";
  const names = usePlaceNames();
  const root = useRef<HTMLDivElement>(null);

  // In a block: newer browsers return a promise from scrollTo, and an effect may only return a cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [slug]);

  useGsap(
    root,
    ({ reduced }) => {
      if (reduced || !governorate) return;
      gsap.from("[data-article-head] > *", {
        y: 40,
        autoAlpha: 0,
        stagger: 0.1,
        duration: 1.1,
        ease: "expo.out",
      });
      gsap.from("[data-photo]", { scale: 1.15, duration: 1.8, ease: "expo.out" });
      gsap.to("[data-photo]", {
        yPercent: 12,
        ease: "none",
        scrollTrigger: { trigger: "[data-hero]", start: "top top", end: "bottom top", scrub: true },
      });
    },
    [governorate?.slug],
  );

  return (
    <Box ref={root} sx={{ bgcolor: "#061A15", color: "#F2ECDD", minHeight: "100vh" }}>
      <SiteHeader />
      <Box component="main" id="main-content">
        <Box
          data-hero
          sx={{ position: "relative", height: { xs: "70svh", md: "86svh" }, overflow: "hidden" }}
        >
          {governorate?.image_url ? (
            <Box
              data-photo
              component="img"
              src={serverAsset(governorate.image_url) ?? undefined}
              alt={tx(governorate, "image_alt") || governorate.name}
              sx={{ position: "absolute", inset: 0, width: "100%", height: "115%", objectFit: "cover" }}
            />
          ) : (
            <Box
              data-photo
              sx={{
                position: "absolute",
                inset: 0,
                display: "grid",
                placeItems: "center",
                background: "radial-gradient(circle at 50% 35%, #1B5446, #061A15 70%)",
              }}
            >
              <Box sx={{ opacity: 0.25 }}>
                <EagleMark size={260} />
              </Box>
            </Box>
          )}
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(3,17,13,0.35) 0%, transparent 30%, rgba(6,26,21,0.96) 92%)",
            }}
          />
          <Box
            data-article-head
            sx={{
              position: "absolute",
              insetInline: 0,
              bottom: 0,
              maxWidth: 1100,
              mx: "auto",
              px: { xs: 2.5, md: 6 },
              pb: { xs: 4, md: 7 },
            }}
          >
            {isPending ? (
              <Skeleton variant="text" width={280} height={90} />
            ) : isError || !governorate ? (
              <Typography
                component="h1"
                sx={{ fontFamily: "Alexandria", fontWeight: 700, fontSize: "2.4rem" }}
              >
                {t("governorates.notFound")}
              </Typography>
            ) : (
              <>
                <Typography sx={{ color: "gold.text" }}>
                  {names.region(governorate.region.slug, governorate.region.name)} ·{" "}
                  {governorate.wing === "RIGHT" ? t("governorates.rightWing") : t("governorates.leftWing")}
                  {t("governorates.feather", { order: governorate.feather_order })}
                </Typography>
                <Typography
                  component="h1"
                  sx={{
                    fontFamily: english ? "Alexandria, sans-serif" : "'Aref Ruqaa', serif",
                    fontWeight: 700,
                    fontSize: english ? { xs: "2.8rem", md: "4.4rem" } : { xs: "3.4rem", md: "5.5rem" },
                    lineHeight: 1.1,
                    color: "#F3E3B3",
                  }}
                >
                  {names.governorate(governorate.slug, governorate.name)}
                </Typography>
                <Typography
                  sx={{ mt: 1, fontSize: { xs: "1.05rem", md: "1.25rem" }, maxWidth: 720, lineHeight: 1.9 }}
                >
                  {tx(governorate, "summary")}
                </Typography>
              </>
            )}
          </Box>
        </Box>

        {governorate && (
          <Box
            sx={{
              maxWidth: 1100,
              mx: "auto",
              px: { xs: 2.5, md: 6 },
              py: { xs: 6, md: 9 },
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "1.6fr 1fr" },
              gap: { xs: 5, md: 8 },
            }}
          >
            <Box component="article">
              {(isEnglish() && governorate.article_en ? governorate.article_en : governorate.article)
                .split(/\n{2,}/)
                .map((paragraph, index) => (
                  <Typography
                    key={index}
                    sx={{
                      fontSize: "1.1rem",
                      lineHeight: 2.1,
                      mb: 2.5,
                      color: "#E4DDCB",
                      "&:first-of-type::first-letter": {
                        fontFamily: "'Aref Ruqaa', serif",
                        fontSize: "1.6em",
                        color: "#E8CF95",
                      },
                    }}
                  >
                    {paragraph}
                  </Typography>
                ))}
            </Box>
            <Box component="aside" aria-labelledby="landmarks-title">
              <Typography
                id="landmarks-title"
                component="h2"
                sx={{
                  fontFamily: "Alexandria",
                  fontWeight: 700,
                  fontSize: "1.3rem",
                  color: "#E8CF95",
                  mb: 2,
                }}
              >
                {t("governorates.landmarks")}
              </Typography>
              <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 2 }}>
                {txPairs(governorate, "landmarks").map((landmark) => (
                  <Box
                    component="li"
                    key={landmark.name}
                    sx={{
                      p: 2,
                      borderRadius: "16px",
                      bgcolor: "#0B2620",
                      border: "1px solid rgba(201,174,115,0.25)",
                    }}
                  >
                    <Typography sx={{ fontWeight: 700 }}>{landmark.name}</Typography>
                    <Typography sx={{ color: "text.secondary", fontSize: "0.92rem", lineHeight: 1.8 }}>
                      {landmark.description}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>
        )}

        {governorate && (
          <Box
            component="nav"
            aria-label={t("governorates.neighbours")}
            sx={{
              maxWidth: 1100,
              mx: "auto",
              px: { xs: 2.5, md: 6 },
              pb: 10,
              display: "flex",
              justifyContent: "space-between",
              gap: 2,
            }}
          >
            {governorate.previous ? (
              <Button
                component={RouterLink}
                to={`/governorates/${governorate.previous.slug}`}
                startIcon={rtl ? <ArrowForwardRounded /> : <ArrowBackRounded />}
                sx={{ color: "#F2ECDD" }}
              >
                {names.governorate(governorate.previous.slug, governorate.previous.name)}
              </Button>
            ) : (
              <span />
            )}
            <Button component={RouterLink} to="/#governorates" sx={{ color: "gold.text" }}>
              {t("governorates.all")}
            </Button>
            {governorate.next ? (
              <Button
                component={RouterLink}
                to={`/governorates/${governorate.next.slug}`}
                endIcon={rtl ? <ArrowBackRounded /> : <ArrowForwardRounded />}
                sx={{ color: "#F2ECDD" }}
              >
                {names.governorate(governorate.next.slug, governorate.next.name)}
              </Button>
            ) : (
              <span />
            )}
          </Box>
        )}
      </Box>
      <SiteFooterNew />
    </Box>
  );
}
