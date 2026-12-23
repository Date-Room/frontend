// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n/config";

const { requestOtp, verifyOtp } = vi.hoisted(() => ({ requestOtp: vi.fn(), verifyOtp: vi.fn() }));
vi.mock("@/lib/authClient", () => ({
  authClient: { requestOtp, verifyOtp, signInWithGoogle: vi.fn(), signInWithApple: vi.fn() },
  authConfigured: () => true,
  fetchAuthConfig: async () => ({ jwt_configured: true, google_enabled: true, apple_enabled: true }),
}));
vi.mock("@/pages/Home", () => ({ default: () => null }));

import Auth from "./Auth";

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function toCodeStep(url = "/auth") {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route path="/home" element={<p>home</p>} />
        <Route path="/r" element={<p>the invited room</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await flush();
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "her@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
  await flush();
  return screen.getByLabelText<HTMLInputElement>("6-digit code");
}
const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });

beforeEach(async () => {
  vi.useFakeTimers();
  sessionStorage.clear();
  requestOtp.mockReset().mockResolvedValue(undefined);
  verifyOtp.mockReset().mockResolvedValue({});
  await i18n.changeLanguage("en");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Auth", () => {
  it("submits on the sixth digit, once, and lands where the person was going", async () => {
    const input = await toCodeStep("/auth?next=%2Fr");
    type(input, "12345");
    expect(verifyOtp).not.toHaveBeenCalled();
    type(input, "123 456");
    type(input, "1234567");
    expect(verifyOtp).toHaveBeenCalledTimes(1);
    expect(verifyOtp.mock.calls[0].slice(0, 2)).toEqual(["her@example.com", "123456"]);
    await flush();
    // The door opens before the page changes.
    expect(screen.queryByText("the invited room")).toBeNull();
    await flush(2000);
    expect(screen.getByText("the invited room")).toBeTruthy();
  });

  it("goes straight in when the person prefers less motion", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    type(await toCodeStep(), "123456");
    await flush();
    expect(screen.getByText("home")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("never sends anyone to another site", async () => {
    type(await toCodeStep("/auth?next=%2F%2Fevil.example"), "123456");
    await flush(2000);
    expect(screen.getByText("home")).toBeTruthy();
  });

  it("shows a wrong code beside the boxes, clears them and lets you retype", async () => {
    verifyOtp.mockRejectedValueOnce(new Error("Wrong code."));
    const input = await toCodeStep();
    type(input, "111111");
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("Wrong code.");
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    type(input, "2");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("makes you wait 30 seconds before sending another code", async () => {
    await toCodeStep();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Resend code in 30s" }).disabled).toBe(true);
    for (let i = 0; i < 30; i += 1) await flush(1000);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("auth.resend") }));
    await flush();
    expect(requestOtp).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toBe("New code sent. Use the latest email.");
    expect(screen.getByRole("button", { name: "Resend code in 30s" })).toBeTruthy();
  });
});
