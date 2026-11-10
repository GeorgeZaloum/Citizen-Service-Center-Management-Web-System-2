import type { FileType } from "@/api/contracts";

const MB = 1024 * 1024;

/** The extensions and browser types of each file kind of the service builder (FR-SRV-03). */
const KINDS: Record<FileType, { extensions: string[]; mime: string }> = {
  PDF: { extensions: ["pdf"], mime: "application/pdf" },
  JPG: { extensions: ["jpg", "jpeg"], mime: "image/jpeg" },
  PNG: { extensions: ["png"], mime: "image/png" },
};

/** The documents an employee asks for (UC-30): the widest limits of the builder. */
export const REQUESTED_DOCUMENT_TYPES: FileType[] = ["PDF", "JPG", "PNG"];
export const REQUESTED_DOCUMENT_MAX_MB = 10;

export type FileProblem = "empty" | "wrongType" | "tooLarge";

/**
 * FR-REQ-02 before the upload: the type (by name and browser type) and the size. The server checks
 * again from the file's content, so a renamed file is still refused there.
 */
export function fileProblem(file: File, allowed: FileType[], maxSizeMb: number): FileProblem | null {
  if (!file.size) return "empty";
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const accepted = allowed.some(
    (kind) => KINDS[kind].extensions.includes(extension) && (!file.type || file.type === KINDS[kind].mime),
  );
  if (!accepted) return "wrongType";
  if (file.size > maxSizeMb * MB) return "tooLarge";
  return null;
}

/** The `accept` attribute of the file input. */
export function acceptOf(allowed: FileType[]): string {
  return allowed
    .flatMap((kind) => [KINDS[kind].mime, ...KINDS[kind].extensions.map((ext) => `.${ext}`)])
    .join(",");
}
