// The room offers more time while there is still time to buy it.
//
// George: "when it's about 5 minutes or so left (you decide).. maybe 10...
// it needs to show the countdown to all members... so that the call doesn't
// just end randomly. The timer indicator should give a clear indicator to
// add more time by buying it."
//
// The countdown itself was already shown to every member. What was wrong was
// the offer: "Add time" appeared with the blink at five minutes, which is
// enough time to notice and not enough to act — paying is a sheet, a card and
// a round trip.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/pages/LiveRoom.tsx", "utf8");

describe("the session countdown", () => {
  it("offers more time ten minutes out", () => {
    expect(src).toContain("const ADD_TIME_SECONDS = 600;");
    expect(src).toContain("remaining <= ADD_TIME_SECONDS");
    expect(src).toContain("{offerTime && (");
  });

  it("but only starts blinking at five", () => {
    expect(src).toContain("const CRITICAL_SECONDS = 300;");
    expect(src).toContain("remaining <= CRITICAL_SECONDS");
    expect(src).toContain("animate-timer-critical-blink");
  });

  it("and shows the clock to everyone in a session room, host or not", () => {
    // The countdown is rendered on expiryMs alone — no isHost in the way.
    const at = src.indexOf("<SessionCountdown");
    expect(at).toBeGreaterThan(0);
    const line = src.slice(src.lastIndexOf("{expiryMs != null", at), at);
    expect(line).not.toContain("isHost");
  });
});
