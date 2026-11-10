import type {
  CenterSettings,
  CenterSettingsRequest,
  IntegrationSettings,
  IntegrationSettingsRequest,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api } from "@/api/http-client";

/** Public: the landing page and UC-02 3a ("Forgot password") show it. */
export async function getCenterSettings(): Promise<CenterSettings> {
  const envelope = await api.get<{ center_settings: CenterSettings }>(ENDPOINTS.centerSettings, undefined, {
    skipSessionExpiry: true,
  });
  return envelope.data.center_settings;
}

/** UC-19 */
export async function updateCenterSettings(input: CenterSettingsRequest): Promise<CenterSettings> {
  const envelope = await api.put<{ center_settings: CenterSettings }>(ENDPOINTS.centerSettings, input);
  return envelope.data.center_settings;
}

type IntegrationsEnvelope = { integration_settings: IntegrationSettings };

/** FR-SET-03: the secrets never come back, only whether each is set and its last four characters. */
export async function getIntegrationSettings(): Promise<IntegrationSettings> {
  return (await api.get<IntegrationsEnvelope>(ENDPOINTS.integrationSettings)).data.integration_settings;
}

export async function updateIntegrationSettings(
  input: IntegrationSettingsRequest,
): Promise<IntegrationSettings> {
  return (await api.put<IntegrationsEnvelope>(ENDPOINTS.integrationSettings, input)).data
    .integration_settings;
}
