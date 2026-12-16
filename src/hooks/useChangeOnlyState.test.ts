// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PROGRESS_POLL_MS, useChangeOnlyState } from "./useChangeOnlyState";

describe("useChangeOnlyState", () => {
  it("does not re-render when a poll reports the same value", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useChangeOnlyState(0);
    });
    const start = renders;
    act(() => result.current[1](0));
    expect(renders).toBe(start);

    act(() => result.current[1](12.5));
    expect(result.current[0]).toBe(12.5);
    const afterChange = renders;
    // A paused player: the same position, tick after tick.
    for (let i = 0; i < 5; i++) act(() => result.current[1](12.5));
    expect(renders).toBe(afterChange);
  });

  it("still applies every real change, including going back", () => {
    const { result } = renderHook(() => useChangeOnlyState(false));
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
  });

  it("keeps one setter for the component's life", () => {
    const { result, rerender } = renderHook(() => useChangeOnlyState(0));
    const first = result.current[1];
    act(() => first(3));
    rerender();
    expect(result.current[1]).toBe(first);
  });

  it("polls progress no faster than once a second", () => {
    expect(PROGRESS_POLL_MS).toBeGreaterThanOrEqual(1000);
  });
});
