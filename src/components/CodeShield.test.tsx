import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeShield } from "./CodeShield";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("CodeShield availability", () => {
  it.each([
    { outerWidth: 1920, innerWidth: 814, outerHeight: 1080, innerHeight: 770 },
    { outerWidth: 1280, innerWidth: 1280, outerHeight: 2000, innerHeight: 1800 },
  ])("does not block navigation or scrolling for window dimensions %j", (dimensions) => {
    vi.stubEnv("DEV", false);
    vi.useFakeTimers();
    for (const [key, value] of Object.entries(dimensions)) {
      vi.spyOn(window, key as keyof typeof dimensions, "get").mockReturnValue(value);
    }
    const originalOverflow = document.documentElement.style.overflow;
    render(<CodeShield />);
    window.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(1600);
    expect(document.getElementById("lvp-code-shield-blur")).toBeNull();
    expect(document.documentElement.style.overflow).toBe(originalOverflow);
  });
});