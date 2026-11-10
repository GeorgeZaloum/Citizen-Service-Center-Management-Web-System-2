import type { IdentitySide } from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api } from "@/api/http-client";

/** Staff photo: `userId` null means the caller's own photo (auth/me/photo/). */
const photoUrl = (userId: number | null) =>
  userId === null ? ENDPOINTS.mePhoto : ENDPOINTS.userPhoto(userId);

/** Downloaded with the session as a blob, never through a public URL. */
export const fetchPhoto = (userId: number | null) => api.blob(photoUrl(userId));

export async function savePhoto(userId: number | null, file: File): Promise<void> {
  const body = new FormData();
  body.append("photo", file);
  await api.put<{ has_photo: boolean }>(photoUrl(userId), body);
}

export async function removePhoto(userId: number | null): Promise<void> {
  await api.delete<{ has_photo: boolean }>(photoUrl(userId));
}

/** The citizen replaces one side of their own ID card image (no review, FR-VER-01). */
export async function replaceIdentityImage(side: IdentitySide, file: File): Promise<void> {
  const body = new FormData();
  body.append("image", file);
  await api.put<null>(ENDPOINTS.meIdentityDocument(side), body);
}
