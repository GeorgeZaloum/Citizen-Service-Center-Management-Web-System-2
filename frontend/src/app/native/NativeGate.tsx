import DnsOutlined from "@mui/icons-material/DnsOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { LogoMark } from "@/components/common/Logo";
import { primitives } from "@/app/theme/tokens";
import { useAuthStore } from "@/features/auth/store";

import { IS_APP, normalizeServer, serverUrl, setServerUrl } from "./app-target";

/** The velvet page of the app's own screens (server address, staff account). */
function VelvetScreen({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        p: 3,
        color: primitives.ivory[50],
        background: `radial-gradient(120% 80% at 50% 0%, ${primitives.velvet[700]} 0%, ${primitives.velvet[900]} 55%, ${primitives.velvet[950]} 100%)`,
      }}
    >
      <Box
        sx={{
          width: "100%",
          maxWidth: 380,
          textAlign: "center",
          display: "grid",
          justifyItems: "center",
          gap: 2,
        }}
      >
        <LogoMark size={88} />
        {children}
      </Box>
    </Box>
  );
}

const goldButton = {
  bgcolor: primitives.gold[300],
  color: primitives.velvet[900],
  fontWeight: 700,
  "&:hover": { bgcolor: primitives.gold[200] },
} as const;

/** First start, or the server cannot be reached: the address of the computer that serves the center. */
function ServerSetup({ lost }: { lost: boolean }) {
  const { t } = useTranslation();
  const current = serverUrl();
  const [value, setValue] = useState(current?.replace(/^https?:\/\//, "") ?? "");
  const [error, setError] = useState<string | null>(
    lost && current ? t("nativeApp.unreachableNow", { server: current }) : null,
  );
  const [busy, setBusy] = useState(false);

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    let url: string;
    try {
      url = normalizeServer(value);
    } catch {
      setError(t("nativeApp.cannotReach"));
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(`${url}/api/v1/center-settings/`, { signal: controller.signal });
      if (!response.ok) throw new Error(String(response.status));
      setServerUrl(url);
      window.location.replace("/citizen");
    } catch {
      setError(t("nativeApp.cannotReach"));
      setBusy(false);
    } finally {
      clearTimeout(timer);
    }
  };

  return (
    <VelvetScreen>
      <Typography component="h1" variant="h5" sx={{ fontWeight: 700 }}>
        {t("nativeApp.serverTitle")}
      </Typography>
      <Typography sx={{ color: `${primitives.ivory[50]}CC`, lineHeight: 1.8 }}>
        {t("nativeApp.serverBody")}
      </Typography>
      <Box
        component="form"
        onSubmit={(event: FormEvent) => void connect(event)}
        sx={{ width: "100%", display: "grid", gap: 2, mt: 1 }}
      >
        <TextField
          value={value}
          onChange={(event) => setValue(event.target.value)}
          label={t("nativeApp.serverLabel")}
          placeholder="192.168.1.20"
          helperText={error ?? t("nativeApp.serverHint")}
          error={!!error}
          autoFocus
          slotProps={{
            htmlInput: { dir: "ltr", inputMode: "url", autoCapitalize: "none", autoCorrect: "off" },
            input: { startAdornment: <DnsOutlined sx={{ mr: 1, color: primitives.gold[300] }} /> },
          }}
          sx={{
            "& .MuiInputBase-root": { bgcolor: `${primitives.velvet[950]}99`, color: primitives.ivory[50] },
            "& .MuiInputLabel-root": { color: `${primitives.ivory[50]}B3` },
            "& .MuiFormHelperText-root": {
              color: error ? primitives.gold[200] : `${primitives.ivory[50]}99`,
            },
            "& .MuiOutlinedInput-notchedOutline": { borderColor: `${primitives.gold[400]}66` },
          }}
        />
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={busy || !value.trim()}
          sx={goldButton}
        >
          {busy ? (
            <CircularProgress size={22} sx={{ color: primitives.velvet[900] }} />
          ) : (
            t("nativeApp.connect")
          )}
        </Button>
      </Box>
    </VelvetScreen>
  );
}

/**
 * The Android app's gate (no effect on the website). The app is the whole system, every account; the
 * server is built in, and its address is asked only when that computer cannot be reached.
 */
export function NativeGate({ children }: { children: ReactNode }) {
  const status = useAuthStore((state) => state.status);
  if (!IS_APP) return <>{children}</>;
  if (!serverUrl() || status === "error") return <ServerSetup lost={status === "error"} />;
  return <>{children}</>;
}
