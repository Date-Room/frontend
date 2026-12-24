import { describe, expect, it } from "vitest";
import { partnerLine } from "./partnerLine";

const at = (inRoom: boolean, inCall: boolean, calling: boolean) => partnerLine({ name: "Omar", inRoom, inCall, calling });

describe("where your date is, in one line", () => {
  it("says they are here even while it rings", () => {
    expect(at(true, false, true)).toBe("Omar is here · ringing");
    expect(at(false, false, true)).toBe("Ringing Omar…");
    expect(at(true, true, true)).toBe("With Omar");
  });
  it("is about the room when no call is on", () => {
    expect(at(true, false, false)).toBe("Omar is here");
    expect(at(true, true, false)).toBe("Omar is on the call");
    expect(at(false, false, false)).toBe("Omar isn't in yet");
  });
});
