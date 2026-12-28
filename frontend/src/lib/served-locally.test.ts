import { describe, expect, it } from "vitest";

import { servedLocally } from "./served-locally";

describe("servedLocally", () => {
  it.each(["localhost", "127.0.0.1", "[::1]"])("is true on %s", (host) => {
    expect(servedLocally(host, false)).toBe(true);
  });

  it.each(["192.168.1.20", "csc.gov.sy", "localhost.example.com"])("is false on %s", (host) => {
    expect(servedLocally(host, false)).toBe(false);
  });

  it("is false in the Android app, whose server is another computer", () => {
    expect(servedLocally("localhost", true)).toBe(false);
  });
});
