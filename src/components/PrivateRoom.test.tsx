import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/i18n/config";
import { ArrivalNoticeBanner, PrivateRoomToggle } from "@/components/PrivateRoom";
import { SayHi } from "@/components/RoomVideo";
import { readPrivateRoom, writePrivateRoom } from "@/lib/togetherArrival";

beforeEach(async () => {
  await i18n.changeLanguage("en");
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** The toggle wired the way LiveRoom wires it: state seeded from storage,
 *  every flip written back. */
function WiredToggle({ roomId, userId }: { roomId: string; userId: string }) {
  const [on, setOn] = useState(() => readPrivateRoom(roomId, userId));
  return (
    <PrivateRoomToggle
      on={on}
      onToggle={() =>
        setOn((was) => {
          writePrivateRoom(roomId, userId, !was);
          return !was;
        })
      }
    />
  );
}

describe("PrivateRoomToggle", () => {
  it("is a switch that reports its state and says what it does", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<PrivateRoomToggle on={false} onToggle={onToggle} />);
    const sw = screen.getByRole("switch", { name: /private room/i });
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(sw).toHaveAttribute("title", "Turn on to be in the room without video starting.");
    fireEvent.click(sw);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<PrivateRoomToggle on onToggle={onToggle} />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch")).toHaveAttribute(
      "title",
      "Video stays off for both of you until you turn this off.",
    );
  });

  it("is honoured across reloads", () => {
    render(<WiredToggle roomId="room-1" userId="me" />);
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    cleanup();

    // A fresh mount is a reload: it reads the switch back.
    render(<WiredToggle roomId="room-1" userId="me" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("switch"));
    cleanup();

    render(<WiredToggle roomId="room-1" userId="me" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("is translated", async () => {
    await act(async () => {
      await i18n.changeLanguage("fr");
    });
    render(<PrivateRoomToggle on={false} onToggle={() => {}} />);
    expect(screen.getByRole("switch", { name: /salle privée/i })).toBeInTheDocument();
  });
});

describe("ArrivalNoticeBanner", () => {
  it("tells the arriving person their partner is here in a private room", () => {
    render(<ArrivalNoticeBanner notice="partner_private" partnerName="George" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("George is here, in a private room");
    expect(status).toHaveTextContent("Video stays off until they turn their private room off.");
  });

  it("tells the private person their partner arrived", () => {
    render(<ArrivalNoticeBanner notice="you_private_partner_here" partnerName="Amara" />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Amara is here");
    expect(status).toHaveTextContent("You're in a private room, so video stays off for both of you.");
  });

  it("renders nothing without a notice", () => {
    const { container } = render(<ArrivalNoticeBanner notice={null} partnerName="George" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("has every string in all four locales", async () => {
    for (const lng of ["en", "fr", "ar", "ar-MA"]) {
      const bundle = i18n.getResourceBundle(lng, "translation") as { room: Record<string, string> };
      for (const key of [
        "privateRoom",
        "privateRoomOnHint",
        "privateRoomOffHint",
        "partnerHerePrivate",
        "partnerHerePrivateDesc",
        "youPrivatePartnerHere",
        "youPrivatePartnerHereDesc",
        "privateBlocksCall",
        "sayHi",
        "sayHiHint",
      ]) {
        expect(bundle.room[key], `${lng}: room.${key}`).toBeTruthy();
      }
      expect(bundle.room.partnerHerePrivate).toContain("{{name}}");
    }
  });
});

describe("SayHi", () => {
  it("unmutes on one tap without starting a drag of the call window", () => {
    const onSayHi = vi.fn();
    const onParentPointerDown = vi.fn();
    render(
      <div onPointerDown={onParentPointerDown}>
        <SayHi pip onSayHi={onSayHi} />
      </div>,
    );
    const btn = screen.getByRole("button", { name: "Your mic is muted. Tap to unmute." });
    expect(btn).toHaveTextContent("Say hi");
    fireEvent.pointerDown(btn);
    fireEvent.click(btn);
    expect(onSayHi).toHaveBeenCalledTimes(1);
    expect(onParentPointerDown).not.toHaveBeenCalled();
  });
});
