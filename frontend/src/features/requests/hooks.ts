import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  CompleteRequestInput,
  RequestDocumentsRequest,
  RequestListParams,
  ServiceRequestDetail,
} from "@/api/contracts";

import {
  addNote,
  completeRequest,
  getRequest,
  listAssignableEmployees,
  listRequests,
  reassignRequest,
  rejectRequest,
  requestDocuments,
  takeRequest,
} from "./api";

export const requestKeys = {
  all: ["requests"] as const,
  list: (params: RequestListParams) => ["requests", "list", params] as const,
  detail: (id: number) => ["requests", "detail", id] as const,
};

export function useRequests(params: RequestListParams) {
  return useQuery({
    queryKey: requestKeys.list(params),
    queryFn: () => listRequests(params),
    placeholderData: keepPreviousData,
  });
}

export function useRequest(id: number) {
  return useQuery({
    queryKey: requestKeys.detail(id),
    queryFn: () => getRequest(id),
    enabled: Number.isFinite(id),
  });
}

/** Every decision returns the fresh request; the list follows. */
function useRequestMutation<TInput>(
  id: number,
  mutationFn: (input: TInput) => Promise<ServiceRequestDetail>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (request) => {
      client.setQueryData(requestKeys.detail(id), request);
      void client.invalidateQueries({ queryKey: ["requests", "list"] });
    },
    // A refused decision (status changed meanwhile, 4b) shows the current state.
    onError: () => void client.invalidateQueries({ queryKey: requestKeys.detail(id) }),
  });
}

export const useTakeRequest = (id: number) => useRequestMutation(id, () => takeRequest(id));

export const useReassignRequest = (id: number) =>
  useRequestMutation(id, (input: { employee_id: number; reason: string }) => reassignRequest(id, input));

export function useAssignableEmployees(id: number, enabled: boolean) {
  return useQuery({
    queryKey: ["requests", "assignable", id],
    queryFn: () => listAssignableEmployees(id),
    enabled,
  });
}

export const useRequestDocuments = (id: number) =>
  useRequestMutation(id, (input: RequestDocumentsRequest) => requestDocuments(id, input));

export const useRejectRequest = (id: number) =>
  useRequestMutation(id, (reason: string) => rejectRequest(id, reason));

export const useCompleteRequest = (id: number) =>
  useRequestMutation(id, (input: CompleteRequestInput) => completeRequest(id, input));

export const useAddNote = (id: number) => useRequestMutation(id, (text: string) => addNote(id, text));
