import type {
  ApplyState,
  CatalogDepartment,
  FeaturedDepartment,
  CatalogParams,
  CatalogService,
  CatalogServiceDetail,
  Paginated,
  RequiredAttachmentWriteRequest,
  Service,
  ServiceDetail,
  ServiceFieldWriteRequest,
  ServiceListParams,
  ServiceStatusRequest,
  ServiceUpdateRequest,
  ServiceWriteRequest,
  StampType,
  StampTypeAdmin,
  StampTypeUpdate,
  StampTypeWrite,
  StampUsage,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

type ServiceEnvelope = { service: ServiceDetail };

/** The department's services (manager) or every department's services (UC-26, administrator). */
export async function listServices(params: ServiceListParams = {}): Promise<Paginated<Service>> {
  const envelope = await api.get<{ services: Service[] }>(ENDPOINTS.services, cleanParams(params));
  return toPaginated(envelope, "services");
}

export async function getService(id: number): Promise<ServiceDetail> {
  return (await api.get<ServiceEnvelope>(ENDPOINTS.service(id))).data.service;
}

/** UC-20: a draft of the manager's department. */
export async function createService(input: ServiceWriteRequest): Promise<ServiceDetail> {
  return (await api.post<ServiceEnvelope>(ENDPOINTS.services, input)).data.service;
}

/** UC-24: a published service gets a new version. */
export async function updateService(id: number, input: ServiceUpdateRequest): Promise<ServiceDetail> {
  return (await api.patch<ServiceEnvelope>(ENDPOINTS.service(id), input)).data.service;
}

/** UC-21 */
export async function addField(id: number, input: ServiceFieldWriteRequest): Promise<ServiceDetail> {
  return (await api.post<ServiceEnvelope>(ENDPOINTS.serviceFields(id), input)).data.service;
}

export async function updateField(
  id: number,
  fieldId: number,
  input: Partial<ServiceFieldWriteRequest>,
): Promise<ServiceDetail> {
  return (await api.patch<ServiceEnvelope>(ENDPOINTS.serviceField(id, fieldId), input)).data.service;
}

export async function deleteField(id: number, fieldId: number): Promise<ServiceDetail> {
  return (await api.delete<ServiceEnvelope>(ENDPOINTS.serviceField(id, fieldId))).data.service;
}

export async function reorderFields(id: number, fieldIds: number[]): Promise<ServiceDetail> {
  return (await api.put<ServiceEnvelope>(ENDPOINTS.serviceFieldsOrder(id), { field_ids: fieldIds })).data
    .service;
}

/** UC-22 */
export async function addAttachment(
  id: number,
  input: RequiredAttachmentWriteRequest,
): Promise<ServiceDetail> {
  return (await api.post<ServiceEnvelope>(ENDPOINTS.serviceAttachments(id), input)).data.service;
}

export async function updateAttachment(
  id: number,
  attachmentId: number,
  input: Partial<RequiredAttachmentWriteRequest>,
): Promise<ServiceDetail> {
  return (await api.patch<ServiceEnvelope>(ENDPOINTS.serviceAttachment(id, attachmentId), input)).data
    .service;
}

export async function deleteAttachment(id: number, attachmentId: number): Promise<ServiceDetail> {
  return (await api.delete<ServiceEnvelope>(ENDPOINTS.serviceAttachment(id, attachmentId))).data.service;
}

/** UC-23 steps 1 – 2: the service exactly as the citizen will see it. */
export async function previewService(id: number): Promise<CatalogServiceDetail> {
  return (await api.get<{ service: CatalogServiceDetail }>(ENDPOINTS.servicePreview(id))).data.service;
}

/** UC-23 */
export async function publishService(id: number): Promise<ServiceDetail> {
  return (await api.post<ServiceEnvelope>(ENDPOINTS.servicePublish(id))).data.service;
}

/** UC-25 (manager), UC-26 (administrator, reason required when suspending). */
export async function setServiceStatus(id: number, input: ServiceStatusRequest): Promise<ServiceDetail> {
  return (await api.patch<ServiceEnvelope>(ENDPOINTS.serviceStatus(id), input)).data.service;
}

/** FR-SRV-04: the stamp kinds and their unit prices in new Syrian pounds (the active ones for a manager,
 * all of them with their use for the System Administrator). */
export async function listStampTypes(): Promise<StampTypeAdmin[]> {
  return (await api.get<{ stamp_types: StampTypeAdmin[] }>(ENDPOINTS.stampTypes)).data.stamp_types;
}

type StampEnvelope = { stamp_type: StampTypeAdmin; services_repriced?: number };

export async function createStampType(input: StampTypeWrite): Promise<StampTypeAdmin> {
  return (await api.post<StampEnvelope>(ENDPOINTS.stampTypes, input)).data.stamp_type;
}

/** A new price is applied to every service that uses the kind; returns how many were repriced. */
export async function updateStampType(id: number, input: StampTypeUpdate): Promise<StampEnvelope> {
  return (await api.patch<StampEnvelope>(ENDPOINTS.stampType(id), input)).data;
}

export async function setStampTypeActive(id: number, isActive: boolean): Promise<StampTypeAdmin> {
  return (await api.post<StampEnvelope>(ENDPOINTS.stampTypeStatus(id), { is_active: isActive })).data
    .stamp_type;
}

export async function deleteStampType(id: number): Promise<void> {
  await api.delete(ENDPOINTS.stampType(id));
}

export async function getStampUsage(id: number): Promise<StampUsage[]> {
  return (await api.get<{ services: StampUsage[] }>(ENDPOINTS.stampTypeUsage(id))).data.services;
}

export async function uploadStampImage(id: number, file: File): Promise<StampTypeAdmin> {
  const body = new FormData();
  body.append("image", file);
  return (await api.put<StampEnvelope>(ENDPOINTS.stampTypeImage(id), body)).data.stamp_type;
}

export async function removeStampImage(id: number): Promise<StampTypeAdmin> {
  return (await api.delete<StampEnvelope>(ENDPOINTS.stampTypeImage(id))).data.stamp_type;
}

/** The English the engine suggests for Arabic texts, nothing saved (shown in the form to correct). */
export async function previewTranslation(
  texts: string[],
): Promise<{ translations: string[]; status: string }> {
  type Result = { result: { translations: string[]; status: string } };
  return (await api.post<Result>(ENDPOINTS.translationPreview, { texts })).data.result;
}

export type { StampType };

/** UC-27: public, no login needed. */
/** The active departments with their number of active services (landing page and catalog filter). */
export async function listCatalogDepartments(): Promise<CatalogDepartment[]> {
  return (await api.get<{ departments: CatalogDepartment[] }>(ENDPOINTS.catalogDepartments)).data.departments;
}

/** The departments the System Administrator chose for the landing page, in their order (at most three). */
export async function listFeaturedDepartments(): Promise<FeaturedDepartment[]> {
  const envelope = await api.get<{ departments: FeaturedDepartment[] }>(
    ENDPOINTS.featuredDepartments,
    undefined,
    {
      skipSessionExpiry: true,
    },
  );
  return envelope.data.departments;
}

export async function listCatalog(params: CatalogParams = {}): Promise<Paginated<CatalogService>> {
  const envelope = await api.get<{ services: CatalogService[] }>(ENDPOINTS.catalog, cleanParams(params), {
    skipSessionExpiry: true,
  });
  return toPaginated(envelope, "services");
}

/** UC-28: the details and what the Apply button leads to. */
export async function getCatalogService(
  id: number,
): Promise<{ service: CatalogServiceDetail; apply: ApplyState }> {
  const envelope = await api.get<{ service: CatalogServiceDetail; apply: ApplyState }>(
    ENDPOINTS.catalogService(id),
    undefined,
    { skipSessionExpiry: true },
  );
  return envelope.data;
}
