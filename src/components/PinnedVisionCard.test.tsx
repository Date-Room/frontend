/**
 * Pinned vision cards on the room stage are arranged by dragging. A tap —
 * less than DRAG_THRESHOLD_PX of travel — opens the photo full-screen
 * instead; a drag only moves the card and never opens it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/i18n/config";
import { PinnedVisionCard } from "@/components/PinnedVisionCard";
import { DRAG_THRESHOLD_PX, isSwipeDown, isTapNotDrag, type VisionBoardItem } from "@/lib/roomWalls";


// jsdom 20 has no PointerEvent, so fireEvent.pointer* would drop clientX/Y.
if (typeof window.PointerEvent === "undefined") {
  class PointerEventShim extends MouseEvent {
    pointerId: number;
    isPrimary: boolean;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.isPrimary = init.isPrimary ?? true;
    }
  }
  window.PointerEvent = PointerEventShim as unknown as typeof PointerEvent;
}

const item: VisionBoardItem = {
  id: "v1",
  image_url: "https://example.com/porch.jpg",
  caption: "A porch like this one",
  x: 0,
  y: 0,
  width: 24,
  shape: "rect",
  z: 1,
  pinned: true,
};

function mount(onOpen = vi.fn()) {
  render(
    <PinnedVisionCard
      roomId="room-1"
      item={item}
      index={0}
      insets={{ edge: 12, top: 68, bottom: 96 }}
      onOpen={onOpen}
    />,
  );
  return { card: screen.getByRole("button", { name: "View A porch like this one" }), onOpen };
}

const at = (card: HTMLElement) => ({ left: parseFloat(card.style.left), top: parseFloat(card.style.top) });

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", { value: 1200, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
});
afterEach(() => cleanup());

describe("PinnedVisionCard tap vs drag", () => {
  it("opens on a tap", () => {
    const { card, onOpen } = mount();
    const before = at(card);
    fireEvent.pointerDown(card, { clientX: 50, clientY: 100 });
    fireEvent.pointerUp(window, { clientX: 50, clientY: 100 });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(at(card)).toEqual(before);
  });

  it("treats a jitter under the threshold as a tap and doesn't nudge the card", () => {
    const { card, onOpen } = mount();
    const before = at(card);
    fireEvent.pointerDown(card, { clientX: 50, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 53, clientY: 104 });
    fireEvent.pointerUp(window, { clientX: 53, clientY: 104 });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(at(card)).toEqual(before);
  });

  it("moves the card on a drag and does not open it", () => {
    const { card, onOpen } = mount();
    const before = at(card);
    fireEvent.pointerDown(card, { clientX: 50, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 250, clientY: 300 });
    fireEvent.pointerUp(window, { clientX: 250, clientY: 300 });
    expect(onOpen).not.toHaveBeenCalled();
    expect(at(card)).toEqual({ left: before.left + 200, top: before.top + 200 });
  });

  it("doesn't open after a cancelled press", () => {
    const { card, onOpen } = mount();
    fireEvent.pointerDown(card, { clientX: 50, clientY: 100 });
    fireEvent.pointerCancel(window);
    fireEvent.pointerUp(window, { clientX: 50, clientY: 100 });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens from the keyboard", () => {
    const { card, onOpen } = mount();
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("gesture thresholds", () => {
  it("splits taps from drags at DRAG_THRESHOLD_PX", () => {
    expect(isTapNotDrag(0, 0)).toBe(true);
    expect(isTapNotDrag(DRAG_THRESHOLD_PX - 1, 0)).toBe(true);
    expect(isTapNotDrag(DRAG_THRESHOLD_PX, 0)).toBe(false);
    expect(isTapNotDrag(6, 6)).toBe(false);
  });

  it("only counts a long, mostly-downward swipe as a close", () => {
    expect(isSwipeDown(0, 120)).toBe(true);
    expect(isSwipeDown(0, 40)).toBe(false);
    expect(isSwipeDown(0, -120)).toBe(false);
    expect(isSwipeDown(100, 120)).toBe(false);
  });
});
