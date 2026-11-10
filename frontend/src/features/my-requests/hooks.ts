import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { CitizenRequestDetail, CitizenRequestListParams, DraftAnswers } from "@/api/contracts";

import {
  cancelRequest,
  createDraft,
  deleteDraft,
  getMyRequest,
  listMyRequests,
  provideDocuments,
  removeAttachment,
  saveDraft,
  getTimeline,
  submitRequest,
  trackRequest,
  uploadAttachment,
  uploadRequestedDocument,
} from "./api";

export const myRequestKeys = {
  all: ["my-requests"] as const,
  list: (params: CitizenRequestListParams) => ["my-requests", "list", params] as const,
  detail: (id: number) => ["my-requests", "detail", id] as const,
};

/** UC-49 */
export function useTrackRequest() {
  return useMutation({ mutationFn: trackRequest });
}

/** UC-50 */
export function useRequestTimeline(id: number) {
  return useQuery({ queryKey: [...myRequestKeys.detail(id), "timeline"], queryFn: () => getTimeline(id) });
}

export function useMyRequests(params: CitizenRequestListParams, enabled = true) {
  return useQuery({
    queryKey: myRequestKeys.list(params),
    queryFn: () => listMyRequests(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** `pollMs`: refetch while waiting for the gateway's confirmation (FR-PAY-02). */
export function useMyRequest(id: number, pollMs: number | false = false) {
  return useQuery({
    queryKey: myRequestKeys.detail(id),
    queryFn: () => getMyRequest(id),
    enabled: Number.isFinite(id),
    refetchInterval: pollMs,
  });
}

export function useCreateDraft() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createDraft,
    onSuccess: (request) => {
      client.setQueryData(myRequestKeys.detail(request.id), request);
      void client.invalidateQueries({ queryKey: ["my-requests", "list"] });
    },
  });
}

/** Every change returns the fresh request; the list follows. */
function useMyRequestMutation<TInput>(
  id: number,
  mutationFn: (input: TInput) => Promise<CitizenRequestDetail>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (request) => {
      client.setQueryData(myRequestKeys.detail(id), request);
      void client.invalidateQueries({ queryKey: ["my-requests", "list"] });
    },
    // A refused change (status changed meanwhile, service changed) shows the current state.
    onError: () => void client.invalidateQueries({ queryKey: myRequestKeys.detail(id) }),
  });
}

export const useSaveDraft = (id: number) =>
  useMyRequestMutation(id, (formData: DraftAnswers) => saveDraft(id, formData));

export const useUploadAttachment = (id: number) =>
  useMyRequestMutation(id, ({ requirementId, file }: { requirementId: number; file: File }) =>
    uploadAttachment(id, requirementId, file),
  );

export const useRemoveAttachment = (id: number) =>
  useMyRequestMutation(id, (attachmentId: number) => removeAttachment(id, attachmentId));

export const useSubmitRequest = (id: number) => useMyRequestMutation(id, () => submitRequest(id));

export const useCancelRequest = (id: number) =>
  useMyRequestMutation(id, (reason: string) => cancelRequest(id, reason));

export const useUploadRequestedDocument = (id: number) =>
  useMyRequestMutation(
    id,
    ({ documentRequestId, itemIndex, file }: { documentRequestId: number; itemIndex: number; file: File }) =>
      uploadRequestedDocument(id, documentRequestId, itemIndex, file),
  );

export const useProvideDocuments = (id: number) =>
  useMyRequestMutation(id, (documentRequestId: number) => provideDocuments(id, documentRequestId));

export function useDeleteDraft(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => deleteDraft(id),
    onSuccess: () => {
      client.removeQueries({ queryKey: myRequestKeys.detail(id) });
      void client.invalidateQueries({ queryKey: ["my-requests", "list"] });
    },
  });
}
