// The night must not stop because this browser blinked.
//
// George: "in the game most likely to, sometimes the web gets stuck on that
// next round button.. until the mobiles have either chosen an option for the
// next question, then the next round button fires. Not sure if this is how
// the bug works exactly.. but I believe it is."
//
// He had the shape of it right. Pressing "Next round" hands over to the
// Dealer, which deals automatically — but only when `ready`, and `ready`
// requires enough players by THIS browser's live count: room presence plus
// the call roster, mapped through the squad members list. Most Likely To
// needs three. One missing presence entry — a phone's link blinking, a
// member list that has not refetched, a laptop in the room but not on the
// call — and the deal never fires. What George then saw was a phone dealing
// the next round instead, and his screen catching up, which looked like the
// button finally firing.
//
// The server already knows better: given no player list it deals in every
// squad member from its own authoritative list, and refuses with
// `not_enough_players` if the squad really is short. So a round that just
// finished with enough players is taken as proof the squad is big enough,
// and the deal is left to the server.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/components/squad/SquadGame.tsx", "utf8");
const dealer = src.slice(src.indexOf("function Dealer({"));

describe("the next round", () => {
  it("knows who was playing a moment ago", () => {
    expect(src).toContain("wasPlaying={round?.players ?? current?.round?.players ?? []}");
    expect(dealer).toContain("wasPlaying.filter((p) => !sitOut.has(p)).length >= info.min");
  });

  it("is not blocked by a live count that is one short", () => {
    expect(dealer).toContain("const trustTheRoom = Boolean(short) && quick && enoughWerePlaying");
    expect(dealer).toContain("const blocker = trustTheRoom ? null : short;");
  });

  it("and only ever trusts the room for a NEXT round, never the first", () => {
    // `quick` is true only when a round already exists. The first deal of
    // a game has no previous roster to trust, so presence is all there is.
    const at = dealer.indexOf("const trustTheRoom");
    expect(dealer.slice(at, at + 120)).toContain("quick");
  });

  it("lets the server pick the players in that case", () => {
    // An empty list is how the API says "you choose" — the engine falls
    // back to every squad member.
    expect(dealer).toContain('trustTheRoom ? [] : players');
  });

  it("and says so out loud when the squad really is short", () => {
    // The refusal that matters is the server's, since it counts its own
    // members. A silent wait was the bug.
    expect(dealer).toContain('code === "not_enough_players"');
    expect(dealer).toContain("needs ${info.min} players");
  });
});
