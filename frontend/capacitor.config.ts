import type { CapacitorConfig } from "@capacitor/cli";

// The citizens' Android app: the React build of `npm run build:app` (dist-app) inside a native shell.
// The pages are served by the app as http://localhost so that it may call the center's server on the
// local network over plain http (this computer, started with start-app-server.bat).
const config: CapacitorConfig = {
  appId: "sy.gov.csc.citizen",
  appName: "مركز الخدمات",
  webDir: "dist-app",
  server: {
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: "#061712",
  },
};

export default config;
