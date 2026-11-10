import type {
  ComplaintDetail,
  ComplaintListParams,
  ComplaintOptions,
  ComplaintRow,
  ComplaintSubject,
  MyComplaint,
  OpenByDepartment,
  Paginated,
  RatingState,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

// ---------------------------------------------------------------------- UC-55
export async function getMyRating(requestId: number): Promise<RatingState> {
  return (await api.get<{ rating_state: RatingState }>(ENDPOINTS.myRating(requestId))).data.rating_state;
}

export interface RatingInput {
  service_score: number;
  employee_score: number;
  comment: string;
}

/** A second submission keeps the first rating and returns it (UC-55 2b, 4b). */
export async function rateRequest(requestId: number, input: RatingInput): Promise<RatingState> {
  return (await api.post<{ rating_state: RatingState }>(ENDPOINTS.myRating(requestId), input)).data
    .rating_state;
}

// ---------------------------------------------------------------------- UC-56, UC-57
export async function getComplaintOptions(requestId: number): Promise<ComplaintOptions> {
  return (await api.get<{ options: ComplaintOptions }>(ENDPOINTS.myComplaintOptions(requestId))).data.options;
}

export interface ComplaintInput {
  request_id: number;
  subject_type: ComplaintSubject | "";
  text: string;
}

export async function submitComplaint(input: ComplaintInput): Promise<MyComplaint> {
  return (await api.post<{ complaint: MyComplaint }>(ENDPOINTS.myComplaints, input)).data.complaint;
}

export async function listMyComplaints(params: { page?: number; page_size?: number } = {}) {
  const envelope = await api.get<{ complaints: MyComplaint[] }>(ENDPOINTS.myComplaints, cleanParams(params));
  return toPaginated(envelope, "complaints");
}

export async function getMyComplaint(id: number): Promise<MyComplaint> {
  return (await api.get<{ complaint: MyComplaint }>(ENDPOINTS.myComplaint(id))).data.complaint;
}

// ---------------------------------------------------------------------- UC-58, UC-59
export type ComplaintPage = Paginated<ComplaintRow> & { open_by_department: OpenByDepartment[] | null };

export async function listComplaints(params: ComplaintListParams = {}): Promise<ComplaintPage> {
  const envelope = await api.get<{
    complaints: ComplaintRow[];
    open_by_department: OpenByDepartment[] | null;
  }>(ENDPOINTS.complaints, cleanParams(params));
  const page = toPaginated({ ...envelope, data: { complaints: envelope.data.complaints } }, "complaints");
  return { ...page, open_by_department: envelope.data.open_by_department };
}

/** UC-58 step 2: an OPEN complaint routed to the caller moves to IN_REVIEW; anything else is only read. */
export async function openComplaint(id: number): Promise<ComplaintDetail> {
  return (await api.post<{ complaint: ComplaintDetail }>(ENDPOINTS.complaintOpen(id))).data.complaint;
}

export async function closeComplaint(id: number, action: string): Promise<ComplaintDetail> {
  return (await api.post<{ complaint: ComplaintDetail }>(ENDPOINTS.complaintClose(id), { action })).data
    .complaint;
}
