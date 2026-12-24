import { useState } from "react";
import { SeoHead } from "@/components/SeoHead";
import { ChaperonViews } from "@/components/landing/ChaperonViews";
import { DoorScene } from "@/components/landing/DoorScene";
import { Evening } from "@/components/landing/Evening";
import { InvitationWriter } from "@/components/landing/InvitationWriter";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { PriceTickets } from "@/components/landing/PriceTickets";
import { RoomDemo } from "@/components/landing/RoomDemo";
import { LANDING_JSON_LD, LANDING_SEO } from "@/lib/seo";

/**
 * Marketing landing, v3 (Dec 2026): "One evening, one take."
 *
 * You arrive in a dark hall with a lit door ajar. Scrolling opens it and walks
 * you into a room set for two, which then stays behind the whole page: the
 * camera (useCamera) moves through it from section to section and finally back
 * out to the hall. So sections have no backgrounds, only `data-shot`. Copy lives under `landing2` in all
 * four locales; Landing.test.tsx fails if one falls behind.
 *
 * Facts the copy must keep true: every room has a 6-character code AND a
 * 4-digit PIN; no end-to-end encryption; no ads; the apps are live; Chaperon
 * is live (Protect free once, Coach in beta); Squad is a request-access beta.
 */

const START = "/auth"; // sign-in funnels every room/purchase action
const JOIN = "/join";
const SQUAD = "/squad";

/** First date, date night, a night in: the order used by the invitation and the tickets. */
const LINKS = [START, START, SQUAD];

export default function Landing() {
  const [shot, setShot] = useState(0);

  return (
    <div id="top" className="lp min-h-screen">
      <SeoHead {...LANDING_SEO} jsonLd={LANDING_JSON_LD} />
      <LandingHeader start={START} join={JOIN} shot={shot} />
      <Evening onShot={setShot}>
        <main>
          <DoorScene start={START} join={JOIN} />
          <RoomDemo />
          <InvitationWriter links={LINKS} />
          <ChaperonViews />
          <PriceTickets links={LINKS} />
        </main>
        <LandingFooter start={START} />
      </Evening>
    </div>
  );
}
