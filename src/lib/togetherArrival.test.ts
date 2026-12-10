import { describe, expect, it } from "vitest";
import {
  INITIAL_ARRIVAL_STATE,
  decideArrival,
  partnerIsPrivate,
  readPrivateRoom,
  stepArrival,
  writePrivateRoom,
  type ArrivalInputs,
  type ArrivalState,
} from "@/lib/togetherArrival";

const together: ArrivalInputs = {
  permanentRoom: true,
  groupRoom: false,
  participantCount: 2,
  myPrivate: false,
  partnerPrivate: false,
  partnerPresent: true,
  tabVisible: true,
};

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("decideArrival", () => {
  it("goes live, camera on, when the partner is here in a Together room", () => {
    expect(decideArrival(together)).toEqual({
      eligible: true,
      privateHold: false,
      shouldBeLive: true,
      autoJoinNow: true,
      publishCamera: true,
      notice: null,
    });
  });

  it("waits for the tab to be visible before joining", () => {
    const d = decideArrival({ ...together, tabVisible: false });
    expect(d.shouldBeLive).toBe(true);
    expect(d.autoJoinNow).toBe(false);
  });

  it("does nothing while the partner is away", () => {
    const d = decideArrival({ ...together, partnerPresent: false });
    expect(d.shouldBeLive).toBe(false);
    expect(d.notice).toBeNull();
  });

  it("never applies to date rooms, squads or watch-party rooms", () => {
    expect(decideArrival({ ...together, permanentRoom: false }).eligible).toBe(false);
    expect(decideArrival({ ...together, groupRoom: true }).eligible).toBe(false);
    expect(decideArrival({ ...together, participantCount: 5 }).eligible).toBe(false);
    // A resting room that no longer allows calls doesn't start one either.
    expect(decideArrival({ ...together, callsAllowed: false }).autoJoinNow).toBe(false);
    // Their own camera rules stand: nothing here turns a camera off.
    expect(decideArrival({ ...together, groupRoom: true, myPrivate: true }).publishCamera).toBe(true);
    expect(decideArrival({ ...together, groupRoom: true }).autoJoinNow).toBe(false);
  });

  it("holds all video while EITHER person is private", () => {
    for (const flags of [
      { myPrivate: true, partnerPrivate: false },
      { myPrivate: false, partnerPrivate: true },
      { myPrivate: true, partnerPrivate: true },
    ]) {
      const d = decideArrival({ ...together, ...flags });
      expect(d.privateHold).toBe(true);
      expect(d.shouldBeLive).toBe(false);
      expect(d.autoJoinNow).toBe(false);
      expect(d.publishCamera).toBe(false);
    }
  });

  it("tells the arriving person their partner is here in a private room", () => {
    expect(decideArrival({ ...together, partnerPrivate: true }).notice).toBe("partner_private");
  });

  it("tells the private person their partner arrived", () => {
    expect(decideArrival({ ...together, myPrivate: true }).notice).toBe("you_private_partner_here");
    expect(decideArrival({ ...together, myPrivate: true, partnerPrivate: true }).notice).toBe(
      "you_private_partner_here",
    );
  });

  it("shows no notice when the partner isn't here", () => {
    expect(decideArrival({ ...together, partnerPresent: false, partnerPrivate: true }).notice).toBeNull();
    expect(decideArrival({ ...together, partnerPresent: false, myPrivate: true }).notice).toBeNull();
  });
});

/** Run a sequence of inputs through the machine, tracking whether we're live. */
function run(
  steps: Array<Partial<ArrivalInputs> & { suppressRise?: boolean; userLeft?: boolean }>,
  start: { live?: boolean; state?: ArrivalState } = {},
) {
  let state = start.state ?? INITIAL_ARRIVAL_STATE;
  let live = start.live ?? false;
  const actions: Array<string | null> = [];
  for (const s of steps) {
    if (s.userLeft) live = false;
    const { suppressRise, userLeft: _u, ...partial } = s;
    const d = decideArrival({ ...together, ...partial });
    const out = stepArrival(state, d, { live, suppressRise });
    state = out.state;
    actions.push(out.action);
    if (out.action === "enter") live = true;
    if (out.action === "leave") live = false;
  }
  return { actions, live, state };
}

describe("stepArrival", () => {
  it("enters when the partner arrives (absent → present)", () => {
    expect(run([{ partnerPresent: false }, { partnerPresent: true }]).actions).toEqual([null, "enter"]);
  });

  it("enters on walking in when they're already here", () => {
    expect(run([{ partnerPresent: true }]).actions).toEqual(["enter"]);
  });

  it("holds an arrival in a background tab and joins once it is visible", () => {
    const r = run([
      { partnerPresent: false, tabVisible: false },
      { partnerPresent: true, tabVisible: false },
      { partnerPresent: true, tabVisible: false },
      { partnerPresent: true, tabVisible: true },
    ]);
    expect(r.actions).toEqual([null, null, null, "enter"]);
  });

  it("forgets a background arrival if the partner leaves before the tab is visible", () => {
    const r = run([
      { partnerPresent: true, tabVisible: false },
      { partnerPresent: false, tabVisible: false },
      { partnerPresent: false, tabVisible: true },
    ]);
    expect(r.actions).toEqual([null, null, null]);
  });

  it("stays left after you hang up, even when the tab comes back to the front", () => {
    const r = run([
      { partnerPresent: true },
      { partnerPresent: true, userLeft: true },
      { partnerPresent: true, tabVisible: false },
      { partnerPresent: true, tabVisible: true },
    ]);
    expect(r.actions).toEqual(["enter", null, null, null]);
    expect(r.live).toBe(false);
  });

  it("enters again when the partner leaves and comes back", () => {
    const r = run([
      { partnerPresent: true },
      { partnerPresent: true, userLeft: true },
      { partnerPresent: false },
      { partnerPresent: true },
    ]);
    expect(r.actions).toEqual(["enter", null, null, "enter"]);
  });

  it("leaves when anyone turns private on, and starts again when it is turned off", () => {
    const r = run([
      { partnerPresent: true },
      { partnerPresent: true, partnerPrivate: true },
      { partnerPresent: true, partnerPrivate: true },
      { partnerPresent: true, partnerPrivate: false },
    ]);
    expect(r.actions).toEqual(["enter", "leave", null, "enter"]);
  });

  it("never joins while private, and leaves a call that was already running", () => {
    expect(run([{ myPrivate: true }, { myPrivate: true }]).actions).toEqual([null, null]);
    expect(run([{ myPrivate: true }], { live: true }).actions).toEqual(["leave"]);
  });

  it("simultaneous arrival: each side enters on its own, no call_started needed", () => {
    // Both tabs see the other appear in the same beat.
    const a = run([{ partnerPresent: false }, { partnerPresent: true }]);
    const b = run([{ partnerPresent: false }, { partnerPresent: true }]);
    expect(a.actions.at(-1)).toBe("enter");
    expect(b.actions.at(-1)).toBe("enter");
  });

  it("doesn't re-enter a call it is already on", () => {
    expect(run([{ partnerPresent: true }], { live: true }).actions).toEqual([null]);
  });

  it("obeys a reload straight after leaving (suppressed rise), but not a later arrival", () => {
    const r = run([
      { partnerPresent: true, suppressRise: true },
      { partnerPresent: false },
      { partnerPresent: true },
    ]);
    expect(r.actions).toEqual([null, null, "enter"]);
  });

  it("does nothing at all in a squad room", () => {
    expect(
      run([{ groupRoom: true, partnerPresent: false }, { groupRoom: true, partnerPresent: true }]).actions,
    ).toEqual([null, null]);
    expect(run([{ groupRoom: true, myPrivate: true }], { live: true }).actions).toEqual([null]);
  });
});

describe("partnerIsPrivate", () => {
  it("reads is_private off anyone but the viewer", () => {
    expect(partnerIsPrivate([{ user_id: "me", is_private: true }], "me")).toBe(false);
    expect(partnerIsPrivate([{ user_id: "them", is_private: true }], "me")).toBe(true);
    expect(partnerIsPrivate([{ sender_id: "them", is_private: true }], "me")).toBe(true);
    expect(partnerIsPrivate([{ user_id: "them" }], "me")).toBe(false);
    expect(partnerIsPrivate([{ user_id: "them", is_private: "yes" }], "me")).toBe(false);
  });
});

describe("private room memory", () => {
  it("is remembered per person per room", () => {
    const s = memoryStorage();
    expect(readPrivateRoom("r1", "u1", s)).toBe(false);
    writePrivateRoom("r1", "u1", true, s);
    expect(readPrivateRoom("r1", "u1", s)).toBe(true);
    expect(readPrivateRoom("r2", "u1", s)).toBe(false);
    expect(readPrivateRoom("r1", "u2", s)).toBe(false);
    writePrivateRoom("r1", "u1", false, s);
    expect(readPrivateRoom("r1", "u1", s)).toBe(false);
  });

  it("survives junk in storage", () => {
    const s = memoryStorage();
    s.setItem("dr:private-room:v1", "{not json");
    expect(readPrivateRoom("r1", "u1", s)).toBe(false);
  });
});
