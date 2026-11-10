import { toast } from "./toast";

/** Downloads a protected file with the session and opens it in a new tab (UC-29 step 4, FR-ARC-03). */
export async function openProtected(load: () => Promise<Blob>, failure: string) {
  const tab = window.open("", "_blank");
  try {
    const url = URL.createObjectURL(await load());
    if (tab) tab.location.href = url;
    else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    tab?.close();
    toast.error(failure);
  }
}
