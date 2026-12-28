import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  CatalogParams,
  RequiredAttachmentWriteRequest,
  ServiceDetail,
  ServiceFieldWriteRequest,
  ServiceListParams,
  ServiceStatusRequest,
  ServiceUpdateRequest,
  ServiceWriteRequest,
  StampTypeUpdate,
  StampTypeWrite,
} from "@/api/contracts";

import {
  addAttachment,
  addField,
  createService,
  createStampType,
  deleteStampType,
  getStampUsage,
  removeStampImage,
  setStampTypeActive,
  updateStampType,
  uploadStampImage,
  deleteAttachment,
  deleteField,
  getCatalogService,
  getService,
  listCatalog,
  listCatalogDepartments,
  listFeaturedDepartments,
  listServices,
  listStampTypes,
  previewService,
  publishService,
  reorderFields,
  setServiceStatus,
  updateAttachment,
  updateField,
  updateService,
} from "./api";

export const serviceKeys = {
  all: ["services"] as const,
  list: (params: ServiceListParams) => ["services", "list", params] as const,
  detail: (id: number) => ["services", "detail", id] as const,
  preview: (id: number) => ["services", "preview", id] as const,
  catalog: (params: CatalogParams) => ["catalog", "list", params] as const,
  catalogDetail: (id: number) => ["catalog", "detail", id] as const,
};

/** The stamp kinds; the System Administrator changes them from the stamps page (refreshed after each change). */
export function useStampTypes() {
  return useQuery({ queryKey: ["stamp-types"], queryFn: listStampTypes, staleTime: 5 * 60_000 });
}

export function useStampUsage(id: number | null) {
  return useQuery({
    queryKey: ["stamp-types", "usage", id],
    queryFn: () => getStampUsage(id as number),
    enabled: id !== null,
  });
}

/** Every change to a kind refreshes the kinds, the services (stamp values) and the catalog. */
function useStampMutation<T, R>(fn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["stamp-types"] });
      void queryClient.invalidateQueries({ queryKey: serviceKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
    },
  });
}

export const useCreateStampType = () => useStampMutation((input: StampTypeWrite) => createStampType(input));
export const useUpdateStampType = () =>
  useStampMutation(({ id, input }: { id: number; input: StampTypeUpdate }) => updateStampType(id, input));
export const useSetStampTypeActive = () =>
  useStampMutation(({ id, isActive }: { id: number; isActive: boolean }) => setStampTypeActive(id, isActive));
export const useDeleteStampType = () => useStampMutation((id: number) => deleteStampType(id));
export const useUploadStampImage = () =>
  useStampMutation(({ id, file }: { id: number; file: File }) => uploadStampImage(id, file));
export const useRemoveStampImage = () => useStampMutation((id: number) => removeStampImage(id));

export function useServices(params: ServiceListParams) {
  return useQuery({
    queryKey: serviceKeys.list(params),
    queryFn: () => listServices(params),
    placeholderData: keepPreviousData,
  });
}

export function useService(id: number) {
  return useQuery({
    queryKey: serviceKeys.detail(id),
    queryFn: () => getService(id),
    enabled: Number.isFinite(id),
  });
}

export function useServicePreview(id: number, enabled: boolean) {
  return useQuery({ queryKey: serviceKeys.preview(id), queryFn: () => previewService(id), enabled });
}

export function useCatalogDepartments() {
  return useQuery({
    queryKey: ["catalog", "departments"],
    queryFn: listCatalogDepartments,
    staleTime: 60_000,
  });
}

export function useFeaturedDepartments() {
  return useQuery({ queryKey: ["catalog", "featured"], queryFn: listFeaturedDepartments, staleTime: 60_000 });
}

export function useCatalog(params: CatalogParams) {
  return useQuery({
    queryKey: serviceKeys.catalog(params),
    queryFn: () => listCatalog(params),
    placeholderData: keepPreviousData,
  });
}

export function useCatalogService(id: number) {
  return useQuery({
    queryKey: serviceKeys.catalogDetail(id),
    queryFn: () => getCatalogService(id),
    enabled: Number.isFinite(id),
    retry: false,
  });
}

/** Every change returns the fresh service page; the lists, the catalog and the department counters follow. */
function useServiceMutation<TInput>(id: number, mutationFn: (input: TInput) => Promise<ServiceDetail>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (service) => {
      client.setQueryData(serviceKeys.detail(id), service);
      void client.invalidateQueries({ queryKey: ["services", "list"] });
      void client.invalidateQueries({ queryKey: serviceKeys.preview(id) });
      void client.invalidateQueries({ queryKey: ["catalog"] });
      void client.invalidateQueries({ queryKey: ["departments"] });
    },
  });
}

export function useCreateService() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ServiceWriteRequest) => createService(input),
    onSuccess: (service) => {
      client.setQueryData(serviceKeys.detail(service.id), service);
      void client.invalidateQueries({ queryKey: ["services", "list"] });
      void client.invalidateQueries({ queryKey: ["departments"] });
    },
  });
}

export const useUpdateService = (id: number) =>
  useServiceMutation(id, (input: ServiceUpdateRequest) => updateService(id, input));

export const useAddField = (id: number) =>
  useServiceMutation(id, (input: ServiceFieldWriteRequest) => addField(id, input));

export const useUpdateField = (id: number) =>
  useServiceMutation(
    id,
    ({ fieldId, input }: { fieldId: number; input: Partial<ServiceFieldWriteRequest> }) =>
      updateField(id, fieldId, input),
  );

export const useDeleteField = (id: number) =>
  useServiceMutation(id, (fieldId: number) => deleteField(id, fieldId));

export const useReorderFields = (id: number) =>
  useServiceMutation(id, (fieldIds: number[]) => reorderFields(id, fieldIds));

export const useAddAttachment = (id: number) =>
  useServiceMutation(id, (input: RequiredAttachmentWriteRequest) => addAttachment(id, input));

export const useUpdateAttachment = (id: number) =>
  useServiceMutation(
    id,
    ({ attachmentId, input }: { attachmentId: number; input: Partial<RequiredAttachmentWriteRequest> }) =>
      updateAttachment(id, attachmentId, input),
  );

export const useDeleteAttachment = (id: number) =>
  useServiceMutation(id, (attachmentId: number) => deleteAttachment(id, attachmentId));

export const usePublishService = (id: number) => useServiceMutation(id, () => publishService(id));

export const useSetServiceStatus = (id: number) =>
  useServiceMutation(id, (input: ServiceStatusRequest) => setServiceStatus(id, input));
