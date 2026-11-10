import type {
  RequestTimeline,
  TrackedRequest,
  CitizenRequest,
  CitizenRequestDetail,
  CitizenRequestListParams,
  DraftAnswers,
  Paginated,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

type RequestEnvelope = { request: CitizenRequestDetail };

/** FR-REQ-07: the citizen's own requests and drafts, newest first. */
export async function listMyRequests(
  params: CitizenRequestListParams = {},
): Promise<Paginated<CitizenRequest>> {
  const envelope = await api.get<{ requests: CitizenRequest[] }>(ENDPOINTS.myRequests, cleanParams(params));
  return toPaginated(envelope, "requests");
}

/** FR-REQ-03: answers, documents, cost and what is missing; then the outcome. */
export async function getMyRequest(id: number): Promise<CitizenRequestDetail> {
  return (await api.get<RequestEnvelope>(ENDPOINTS.myRequest(id))).data.request;
}

/** FR-REQ-06: "Apply" starts a draft on the newest version of the service. */
export async function createDraft(serviceId: number): Promise<CitizenRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.myRequests, { service_id: serviceId })).data.request;
}

/** FR-REQ-01, FR-REQ-06: each answer is checked by its field type; null removes one. */
export async function saveDraft(id: number, formData: DraftAnswers): Promise<CitizenRequestDetail> {
  return (await api.patch<RequestEnvelope>(ENDPOINTS.myRequest(id), { form_data: formData })).data.request;
}

export async function deleteDraft(id: number): Promise<void> {
  await api.delete(ENDPOINTS.myRequest(id));
}

/** FR-REQ-02: the document of one required attachment; a new upload replaces the previous one. */
export async function uploadAttachment(
  id: number,
  requirementId: number,
  file: File,
): Promise<CitizenRequestDetail> {
  const body = new FormData();
  body.append("requirement_id", String(requirementId));
  body.append("file", file);
  return (await api.post<RequestEnvelope>(ENDPOINTS.myRequestAttachments(id), body)).data.request;
}

export async function removeAttachment(id: number, attachmentId: number): Promise<CitizenRequestDetail> {
  return (await api.delete<RequestEnvelope>(ENDPOINTS.myRequestAttachment(id, attachmentId))).data.request;
}

/** FR-REQ-04, FR-REQ-05: the reference number, and the request reaches the service's department. */
export async function submitRequest(id: number): Promise<CitizenRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.myRequestSubmit(id))).data.request;
}

/** FR-REQ-09: before processing starts; a paid fee is refunded. */
export async function cancelRequest(id: number, reason: string): Promise<CitizenRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.myRequestCancel(id), { reason })).data.request;
}

/** FR-REQ-08: one of the documents the employee asked for (UC-30). */
export async function uploadRequestedDocument(
  id: number,
  documentRequestId: number,
  itemIndex: number,
  file: File,
): Promise<CitizenRequestDetail> {
  const body = new FormData();
  body.append("item_index", String(itemIndex));
  body.append("file", file);
  return (await api.post<RequestEnvelope>(ENDPOINTS.myRequestDocumentFiles(id, documentRequestId), body)).data
    .request;
}

/** FR-REQ-08: every document uploaded, the request goes back to the employee. */
export async function provideDocuments(id: number, documentRequestId: number): Promise<CitizenRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.myRequestProvideDocuments(id, documentRequestId))).data
    .request;
}

/** Files are downloaded with the session, never through a public URL. */
export const fetchMyAttachment = (id: number, attachmentId: number) =>
  api.blob(ENDPOINTS.myRequestAttachment(id, attachmentId));
export const fetchMyResultDocument = (id: number) => api.blob(ENDPOINTS.myRequestResultDocument(id));

/** UC-49 */
export async function trackRequest(reference_number: string): Promise<TrackedRequest> {
  return (await api.get<{ request: TrackedRequest }>(ENDPOINTS.myRequestTrack, { reference_number })).data
    .request;
}

/** UC-50 */
export async function getTimeline(id: number): Promise<RequestTimeline> {
  return (await api.get<{ timeline: RequestTimeline }>(ENDPOINTS.myRequestTimeline(id))).data.timeline;
}
