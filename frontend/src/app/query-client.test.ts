import { onlineManager } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { servedLocally } from "@/lib/served-locally";

import { createQueryClient } from "./query-client";

vi.mock("@/lib/served-locally", () => ({ servedLocally: vi.fn() }));

describe("createQueryClient while the browser is offline", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("still asks a server on this computer", async () => {
    vi.mocked(servedLocally).mockReturnValue(true);
    onlineManager.setOnline(false);
    await expect(createQueryClient().fetchQuery({ queryKey: ["a"], queryFn: () => "answer" })).resolves.toBe(
      "answer",
    );
  });

  it("waits for the network when the server is elsewhere", () => {
    vi.mocked(servedLocally).mockReturnValue(false);
    onlineManager.setOnline(false);
    const client = createQueryClient();
    const queryFn = vi.fn(() => "answer");
    void client.fetchQuery({ queryKey: ["b"], queryFn }).catch(() => undefined);
    expect(client.getQueryState(["b"])?.fetchStatus).toBe("paused");
    expect(queryFn).not.toHaveBeenCalled();
  });
});
