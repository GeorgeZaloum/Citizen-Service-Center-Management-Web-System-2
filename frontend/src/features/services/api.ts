import type {
  ApplyState,
  CatalogDepartment,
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

/** FR-SRV-04: the stamp kinds and their unit prices in new Syrian pounds. */
export async function listStampTypes(): Promise<StampType[]> {
  return (await api.get<{ stamp_types: StampType[] }>(ENDPOINTS.stampTypes)).data.stamp_types;
}

/** UC-27: public, no login needed. */
/** The active departments with their number of active services (landing page and catalog filter). */
export async function listCatalogDepartments(): Promise<CatalogDepartment[]> {
  return (await api.get<{ departments: CatalogDepartment[] }>(ENDPOINTS.catalogDepartments)).data.departments;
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
