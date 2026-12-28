import { beforeEach, describe, expect, it } from "vitest";

import { toast, useToastStore } from "./toast";

const messages = () => useToastStore.getState().queue.map((item) => item.message);

describe("toasts", () => {
  beforeEach(() => useToastStore.setState({ queue: [] }));

  it("shows the newest message at once instead of after the earlier ones", () => {
    toast.success("uploaded 1");
    toast.success("uploaded 2");
    toast.error("payment failed");
    expect(messages()).toEqual(["payment failed"]);
  });

  it("keeps an error until it is read", () => {
    toast.error("payment failed");
    toast.success("saved");
    expect(messages()).toEqual(["payment failed", "saved"]);
  });
});
