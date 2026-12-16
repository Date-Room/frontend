// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNow, useTimeReached } from "./useClock";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-08T20:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("useNow", () => {
  it("ticks once per interval", () => {
    const { result } = renderHook(() => useNow(1000));
    const t0 = result.current;
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current - t0).toBe(1000);
  });
});

describe("useTimeReached", () => {
  it("flips at the moment, with one re-render rather than one a second", () => {
    let renders = 0;
    const target = Date.now() + 60_000;
    const { result } = renderHook(() => {
      renders++;
      return useTimeReached(target);
    });
    expect(result.current).toBe(false);
    const before = renders;
    act(() => vi.advanceTimersByTime(59_000));
    expect(result.current).toBe(false);
    expect(renders).toBe(before);
    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current).toBe(true);
    expect(renders).toBe(before + 1);
  });

  it("is true straight away for a moment already past, false for none", () => {
    const past = Date.now() - 1;
    expect(renderHook(() => useTimeReached(past)).result.current).toBe(true);
    expect(renderHook(() => useTimeReached(null)).result.current).toBe(false);
  });

  it("never fires for an unparseable time", () => {
    const bad = new Date("nonsense").getTime();
    const { result } = renderHook(() => useTimeReached(bad));
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits out a date weeks away instead of firing early", () => {
    const target = Date.now() + 40 * 86_400_000;
    const { result } = renderHook(() => useTimeReached(target));
    act(() => vi.advanceTimersByTime(30 * 86_400_000));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(10 * 86_400_000));
    expect(result.current).toBe(true);
  });

  it("follows a new target in the same render", () => {
    const { result, rerender } = renderHook(({ t }) => useTimeReached(t), {
      initialProps: { t: Date.now() + 60_000 as number | null },
    });
    expect(result.current).toBe(false);
    rerender({ t: Date.now() - 1 });
    expect(result.current).toBe(true);
    rerender({ t: Date.now() + 60_000 });
    expect(result.current).toBe(false);
  });
});
