/**
 * Tap a vision-board photo and it opens full-screen with its caption and
 * who added it; tap the backdrop, press Escape or swipe down to close. The
 * lightbox is modal: focus moves in, Tab stays in, and focus goes back to
 * whatever opened it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/i18n/config";
import { VisionLightbox } from "@/components/VisionLightbox";
import type { VisionBoardItem } from "@/lib/roomWalls";

function item(over: Partial<VisionBoardItem> = {}): VisionBoardItem {
  return {
    id: "v1",
    image_url: "https://example.com/kyoto.jpg",
    caption: "Kyoto in the spring",
    x: 0,
    y: 0,
    width: 24,
    shape: "rect",
    z: 1,
    added_by: "partner",
    added_by_name: "Sam",
    ...over,
  };
}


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

afterEach(() => cleanup());

function swipe(el: Element, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(el, { pointerId: 1, isPrimary: true, clientX: from[0], clientY: from[1] });
  fireEvent.pointerMove(el, { pointerId: 1, isPrimary: true, clientX: to[0], clientY: to[1] });
  fireEvent.pointerUp(el, { pointerId: 1, isPrimary: true, clientX: to[0], clientY: to[1] });
}

describe("VisionLightbox", () => {
  it("is a labelled modal showing the photo, caption and who added it", () => {
    render(<VisionLightbox item={item()} viewerId="me" onClose={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Kyoto in the spring");
    expect(screen.getByRole("img", { name: "Kyoto in the spring" })).toHaveAttribute(
      "src",
      "https://example.com/kyoto.jpg",
    );
    expect(screen.getByText("Added by Sam")).toBeInTheDocument();
  });

  it("calls your own photo yours, never by your name", () => {
    render(
      <VisionLightbox item={item({ added_by: "me", added_by_name: "George" })} viewerId="me" onClose={() => {}} />,
    );
    expect(screen.getByText("Added by you")).toBeInTheDocument();
    expect(screen.queryByText(/George/)).toBeNull();
  });

  it("shows a PDF in the same overlay", () => {
    render(
      <VisionLightbox
        item={item({ image_url: "https://example.com/plan.pdf", caption: "House plan", media_type: "pdf" })}
        viewerId="me"
        onClose={() => {}}
      />,
    );
    const frame = screen.getByTitle("House plan");
    expect(frame.tagName).toBe("IFRAME");
    expect(screen.getByRole("dialog")).toContainElement(frame);
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(<VisionLightbox item={item()} viewerId="me" onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a tap on the backdrop or the photo, but not on its controls", () => {
    const onClose = vi.fn();
    const onEdit = vi.fn();
    render(<VisionLightbox item={item()} viewerId="me" onClose={onClose} onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onEdit).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("img"));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes on a swipe down, not on a short or sideways one", () => {
    const onClose = vi.fn();
    render(<VisionLightbox item={item()} viewerId="me" onClose={onClose} />);
    const dialog = screen.getByRole("dialog");
    swipe(dialog, [100, 100], [100, 140]); // too short
    swipe(dialog, [100, 100], [260, 190]); // mostly sideways
    swipe(dialog, [100, 100], [80, 100]); // horizontal
    expect(onClose).not.toHaveBeenCalled();
    swipe(dialog, [100, 100], [110, 220]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves focus in, traps Tab, and hands focus back on close", () => {
    const opener = document.createElement("button");
    opener.textContent = "open";
    document.body.appendChild(opener);
    opener.focus();

    const { unmount } = render(
      <VisionLightbox item={item()} viewerId="me" onClose={() => {}} onEdit={() => {}} onRemove={() => {}} />,
    );
    const close = screen.getByRole("button", { name: "Close" });
    expect(document.activeElement).toBe(close);

    // Close is the last control: Tab wraps to the first (Edit), Shift+Tab back.
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit" }));
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(close);

    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("locks page scroll while open and restores it after", () => {
    document.body.style.overflow = "auto";
    const { unmount } = render(<VisionLightbox item={item()} viewerId="me" onClose={() => {}} />);
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("auto");
  });
});
