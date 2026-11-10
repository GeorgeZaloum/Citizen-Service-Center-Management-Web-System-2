import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { IdentitySide } from "@/api/contracts";
import { fetchMe } from "@/features/auth/api";
import { useAuthStore } from "@/features/auth/store";

import { fetchPhoto, removePhoto, replaceIdentityImage, savePhoto } from "./api";

export const photoKey = (userId: number) => ["user-photo", userId] as const;

/** The photo of an account as a blob, only when the account has one. */
export function usePhoto(userId: number, hasPhoto: boolean, isSelf: boolean) {
  return useQuery({
    queryKey: photoKey(userId),
    queryFn: () => fetchPhoto(isSelf ? null : userId),
    enabled: hasPhoto,
    staleTime: 5 * 60_000,
  });
}

/** Set, change or remove a photo; the account, the lists and (for my own) the session user follow. */
export function usePhotoMutations(userId: number, isSelf: boolean) {
  const client = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: photoKey(userId) });
    void client.invalidateQueries({ queryKey: ["users"] });
    if (isSelf) setUser(await fetchMe());
  };
  const target = isSelf ? null : userId;
  return {
    save: useMutation({ mutationFn: (file: File) => savePhoto(target, file), onSuccess: refresh }),
    remove: useMutation({ mutationFn: () => removePhoto(target), onSuccess: refresh }),
  };
}

/** The citizen replaces one side of their ID card image; the shown image is reloaded. */
export function useReplaceIdentityImage(userId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ side, file }: { side: IdentitySide; file: File }) => replaceIdentityImage(side, file),
    onSuccess: (_result, { side }) =>
      client.invalidateQueries({ queryKey: ["identity-document", userId, side] }),
  });
}
