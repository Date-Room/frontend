import { describe, expect, it } from "vitest";
import { auditDay, auditSentence } from "./AdminAudit";

const say = (action: string, payload: Record<string, unknown> | null = null, target_id: string | null = null) => auditSentence({ action, payload, target_id });

describe("auditSentence", () => {
  it("says what happened", () => {
    expect(say("set_squad_mode", { mode: "live" })).toBe("Set Squad to live");
    expect(say("set_squad_mode", null, "beta")).toBe("Set Squad to beta");
    expect(say("grant_squad_beta", { gift_nights: 0 })).toBe("Let someone into Squad");
    expect(say("grant_squad_beta", { gift_nights: 4 })).toBe("Let someone into Squad with 4 nights");
    expect(say("grant_coach_beta", { calls: 1 })).toBe("Gave someone 1 Coach call");
    expect(say("set_admin", { is_admin: false })).toBe("Removed someone's admin rights");
    expect(say("revoke_subscription", { count: 0 })).toMatch(/none was active/);
    expect(say("update_promo", { is_active: false })).toBe("Paused a promo code");
    expect(say("decline_coach_beta", { reason: "not_yet" })).toBe("Declined a Coach beta request (not yet)");
  });
  it("still reads as words for an action it doesn't know, or one with no details", () => {
    expect(say("some_new_action")).toBe("Some new action");
    expect(say("grant_product")).toBe("Gave someone a plan");
  });
});

describe("auditDay", () => {
  it("names today and yesterday, then dates", () => {
    const now = new Date(2026, 11, 23, 9);
    expect(auditDay(new Date(2026, 11, 23, 0, 5).toISOString(), now)).toBe("Today");
    expect(auditDay(new Date(2026, 11, 22, 23, 55).toISOString(), now)).toBe("Yesterday");
    expect(auditDay(new Date(2026, 11, 20, 12).toISOString(), now)).toBe("Sunday, December 20");
    expect(auditDay(new Date(2025, 11, 20, 12).toISOString(), now)).toMatch(/2025/);
  });
});
