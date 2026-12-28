import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ColorModeProvider } from "@/app/theme/ColorModeProvider";

import { servedLocally } from "@/lib/served-locally";

import { OfflineScreen } from "./OfflineScreen";

vi.mock("@/lib/served-locally", () => ({ servedLocally: vi.fn(() => false) }));

function setOnline(value: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);
}

function renderScreen() {
  return render(
    <ColorModeProvider>
      <OfflineScreen />
    </ColorModeProvider>,
  );
}

describe("OfflineScreen", () => {
  beforeEach(() => void vi.mocked(servedLocally).mockReturnValue(false));
  afterEach(() => vi.restoreAllMocks());

  it("shows nothing while online", () => {
    setOnline(true);
    renderScreen();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("never shows on the computer that serves the site", () => {
    vi.mocked(servedLocally).mockReturnValue(true);
    setOnline(false);
    renderScreen();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("covers the page while offline and leaves when the connection returns", () => {
    setOnline(false);
    renderScreen();
    expect(screen.getByRole("alertdialog", { name: "لا يوجد اتصال بالإنترنت" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إعادة المحاولة" })).toBeInTheDocument();

    setOnline(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
