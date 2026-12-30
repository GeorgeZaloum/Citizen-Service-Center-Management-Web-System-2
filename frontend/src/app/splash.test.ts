import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Splash = typeof import("./splash");

/** A fresh page load: the screen of index.html, the module from its start, and the clock at zero. */
async function load(): Promise<Splash> {
  vi.resetModules();
  document.body.innerHTML = '<div id="splash"></div><div id="root"></div>';
  return import("./splash");
}
const shown = () => document.querySelector("#splash:not(.gone)") !== null;

describe("the loading screen", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("stays two seconds even when the page is ready at once", async () => {
    const splash = await load();
    const start = performance.now();
    splash.startSplash();
    await vi.advanceTimersByTimeAsync(splash.SHORTEST - start - 10);
    expect(shown()).toBe(true);
    expect(document.getElementById("root")).toHaveAttribute("inert");
    await vi.advanceTimersByTimeAsync(20);
    expect(shown()).toBe(false);
    expect(document.getElementById("root")).not.toHaveAttribute("inert");
    await vi.advanceTimersByTimeAsync(500);
    expect(document.getElementById("splash")).toBeNull();
  });

  it("waits for everything that holds it, then runs what waited", async () => {
    const splash = await load();
    const [session, scene] = [splash.holdSplash(), splash.holdSplash()];
    const opening = vi.fn();
    splash.whenSplashOpen(opening);
    splash.startSplash();
    await vi.advanceTimersByTimeAsync(3000);
    session();
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown()).toBe(true);
    expect(opening).not.toHaveBeenCalled();
    scene();
    await vi.advanceTimersByTimeAsync(200);
    expect(shown()).toBe(false);
    expect(opening).toHaveBeenCalledOnce();
  });

  it("never stays longer than the limit, and never comes back", async () => {
    const splash = await load();
    splash.holdSplash();
    splash.startSplash();
    await vi.advanceTimersByTimeAsync(splash.LONGEST + 10);
    expect(shown()).toBe(false);
    splash.holdSplash();
    expect(splash.splashOpen()).toBe(true);
  });
});
