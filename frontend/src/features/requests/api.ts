import type {
  AssignableEmployee,
  CompleteRequestInput,
  IdentitySide,
  Paginated,
  RequestDocumentsRequest,
  RequestListParams,
  ServiceRequest,
  ServiceRequestDetail,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

type RequestEnvelope = { request: ServiceRequestDetail };

/** The requests of the caller's department, oldest first (FR-PRC-01 order). */
export async function listRequests(params: RequestListParams = {}): Promise<Paginated<ServiceRequest>> {
  const envelope = await api.get<{ requests: ServiceRequest[] }>(ENDPOINTS.requests, cleanParams(params));
  return toPaginated(envelope, "requests");
}

/** UC-29 */
export async function getRequest(id: number): Promise<ServiceRequestDetail> {
  return (await api.get<RequestEnvelope>(ENDPOINTS.request(id))).data.request;
}

/** UC-29 step 4: files are downloaded with the session, never through a public URL; each access is logged. */
export const fetchRequestAttachment = (id: number, attachmentId: number) =>
  api.blob(ENDPOINTS.requestAttachment(id, attachmentId));
export const fetchRequestIdentityDocument = (id: number, side: IdentitySide) =>
  api.blob(ENDPOINTS.requestIdentityDocument(id, side));
export const fetchResultDocument = (id: number) => api.blob(ENDPOINTS.requestResultDocument(id));

/** UC-45 */
export async function takeRequest(id: number): Promise<ServiceRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.requestTake(id))).data.request;
}

/** UC-47 */
export async function listAssignableEmployees(id: number): Promise<AssignableEmployee[]> {
  return (await api.get<{ employees: AssignableEmployee[] }>(ENDPOINTS.requestAssignableEmployees(id))).data
    .employees;
}

export async function reassignRequest(
  id: number,
  input: { employee_id: number; reason: string },
): Promise<ServiceRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.requestReassign(id), input)).data.request;
}

/** UC-30 */
export async function requestDocuments(
  id: number,
  input: RequestDocumentsRequest,
): Promise<ServiceRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.requestDocuments(id), input)).data.request;
}

/** UC-31 */
export async function rejectRequest(id: number, reason: string): Promise<ServiceRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.requestReject(id), { reason })).data.request;
}

/** UC-32: multipart when the resulting PDF is attached. */
export async function completeRequest(
  id: number,
  input: CompleteRequestInput,
): Promise<ServiceRequestDetail> {
  let body: CompleteRequestInput | FormData = input;
  if ("result_document" in input) {
    body = new FormData();
    body.append("result_document", input.result_document);
    body.append("appointment_notes", input.appointment_notes ?? "");
  }
  return (await api.post<RequestEnvelope>(ENDPOINTS.requestComplete(id), body)).data.request;
}

/** UC-33 */
export async function addNote(id: number, text: string): Promise<ServiceRequestDetail> {
  return (await api.post<RequestEnvelope>(ENDPOINTS.requestNotes(id), { text })).data.request;
}
