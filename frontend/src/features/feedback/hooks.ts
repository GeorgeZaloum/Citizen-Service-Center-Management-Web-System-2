import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { ComplaintListParams } from "@/api/contracts";

import {
  closeComplaint,
  getComplaintOptions,
  getMyComplaint,
  getMyRating,
  listComplaints,
  listMyComplaints,
  openComplaint,
  rateRequest,
  submitComplaint,
  type ComplaintInput,
  type RatingInput,
} from "./api";

export const feedbackKeys = {
  rating: (requestId: number) => ["feedback", "rating", requestId] as const,
  options: (requestId: number) => ["feedback", "complaint-options", requestId] as const,
  mine: ["feedback", "my-complaints"] as const,
  myComplaint: (id: number) => ["feedback", "my-complaints", id] as const,
  complaints: ["complaints"] as const,
  complaint: (id: number) => ["complaints", "detail", id] as const,
};

export function useMyRating(requestId: number, enabled = true) {
  return useQuery({
    queryKey: feedbackKeys.rating(requestId),
    queryFn: () => getMyRating(requestId),
    enabled: enabled && Number.isFinite(requestId),
  });
}

export function useRateRequest(requestId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RatingInput) => rateRequest(requestId, input),
    onSuccess: (state) => {
      client.setQueryData(feedbackKeys.rating(requestId), state);
      void client.invalidateQueries({ queryKey: ["my-requests"] });
    },
  });
}

export function useComplaintOptions(requestId: number, enabled: boolean) {
  return useQuery({
    queryKey: feedbackKeys.options(requestId),
    queryFn: () => getComplaintOptions(requestId),
    enabled,
  });
}

export function useSubmitComplaint() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ComplaintInput) => submitComplaint(input),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["feedback"] }),
  });
}

export function useMyComplaints(params: { page?: number; page_size?: number }) {
  return useQuery({
    queryKey: [...feedbackKeys.mine, params],
    queryFn: () => listMyComplaints(params),
    placeholderData: keepPreviousData,
  });
}

export function useMyComplaint(id: number) {
  return useQuery({
    queryKey: feedbackKeys.myComplaint(id),
    queryFn: () => getMyComplaint(id),
    enabled: Number.isFinite(id),
  });
}

export function useComplaints(params: ComplaintListParams) {
  return useQuery({
    queryKey: [...feedbackKeys.complaints, "list", params],
    queryFn: () => listComplaints(params),
    placeholderData: keepPreviousData,
  });
}

/** Opening is a POST (it may start the review), so it runs once per visit and is cached as a query. */
export function useOpenedComplaint(id: number) {
  return useQuery({
    queryKey: feedbackKeys.complaint(id),
    queryFn: () => openComplaint(id),
    enabled: Number.isFinite(id),
    staleTime: Infinity,
  });
}

export function useCloseComplaint(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: string) => closeComplaint(id, action),
    onSuccess: (complaint) => {
      client.setQueryData(feedbackKeys.complaint(id), complaint);
      void client.invalidateQueries({ queryKey: [...feedbackKeys.complaints, "list"] });
    },
  });
}
