/*
 * Terms of service — production draft.
 *
 * TODO(legal): this page is a plain-language draft for review by counsel
 * before any production launch. Several clauses (governing law,
 * arbitration, liability cap) are placeholders and must be confirmed by
 * a qualified lawyer in the relevant jurisdiction.
 */

import { BRAND_NAME } from "@/lib/constants";
import { LegalShell, type LegalSection } from "@/components/LegalShell";

const LAST_UPDATED = "17 August 2026";
const LEGAL_EMAIL = "legal@dateroom.io";

export default function Terms() {
  const sections: LegalSection[] = [
    {
      id: "acceptance",
      title: "Acceptance",
      body: (
        <p>
          {BRAND_NAME} is operated by Wired Intelligence Ltd. (trading as
          Blache) (&ldquo;we&rdquo;, &ldquo;us&rdquo;). These terms are the end-user
          licence agreement and terms of use for the {BRAND_NAME} iOS app and
          web service. By creating an account, signing in, or otherwise using
          {" "}
          {BRAND_NAME}, you agree to these terms. If you don't agree, please
          don't use the service.
        </p>
      ),
    },
    {
      id: "eligibility",
      title: "Eligibility",
      body: (
        <p>
          You must be at least 18 years old and legally able to enter into a
          contract in your jurisdiction. {BRAND_NAME} is designed for adult,
          consensual one-to-one connection.
        </p>
      ),
    },
    {
      id: "your-account",
      title: "Your account",
      body: (
        <p>
          You agree to provide accurate information when you sign up and keep
          your sign-in details safe. You are responsible for the activity that
          happens under your account. One person, one account. Don't share
          credentials.
        </p>
      ),
    },
    {
      id: "acceptable-use",
      title: "Acceptable use",
      body: (
        <>
          <p>Don't use {BRAND_NAME} to:</p>
          <ul className="list-disc pl-5 space-y-2 marker:text-primary/60">
            <li>harass, threaten, or stalk anyone;</li>
            <li>contact, expose, or attempt to involve a minor;</li>
            <li>
              record, screenshot, or capture another participant without their
              explicit consent;
            </li>
            <li>impersonate another person or misrepresent who you are;</li>
            <li>
              share content that is illegal where you are or where the other
              participant is (including but not limited to non-consensual
              imagery and content depicting minors);
            </li>
            <li>scrape, reverse engineer, or automate the service; or</li>
            <li>
              attempt to disrupt the service or circumvent its security or rate
              limits.
            </li>
          </ul>
          <p>
            We may suspend or terminate accounts that violate these rules, with
            or without notice depending on severity.
          </p>
        </>
      ),
    },
    {
      id: "subscriptions",
      title: "Subscriptions and billing",
      body: (
        <>
          <p>
            {BRAND_NAME} offers paid products. How you are billed depends on
            where you buy:
          </p>
          <ul className="list-disc pl-5 space-y-2 marker:text-primary/60">
            <li>
              <span className="text-cream/90">On iOS</span>, all purchases — the
              Together subscription, the Date Pack and Long Pack, and any
              in-session time extensions — are made through Apple's in-app
              purchase and charged to your Apple ID account.
            </li>
            <li>
              <span className="text-cream/90">On the web</span>, purchases are
              billed through Stripe.
            </li>
          </ul>

          <p className="text-cream/90">
            Together — auto-renewable subscription
          </p>
          <p>
            Together is an auto-renewable subscription &ldquo;for two&rdquo;,
            priced at US$19.99 per month (or the equivalent in your local
            currency, shown at the time of purchase). When you confirm the
            purchase in the iOS app, payment is charged to your Apple ID account.
            The subscription automatically renews for a further one-month period
            at the same price unless auto-renew is turned off at least 24 hours
            before the end of the current period. Your Apple ID account is
            charged for the renewal within the 24 hours before the current period
            ends.
          </p>
          <p>
            You can manage the subscription or turn off auto-renewal at any time
            in your device's App Store account settings (on iOS: Settings &rarr;
            your name &rarr; Subscriptions). Deleting the app does not cancel the
            subscription — you must turn off auto-renewal in your App Store
            settings. On the web, you can cancel from your account settings;
            cancellation takes effect at the end of the current billing period
            and you keep access until then.
          </p>
          <p>
            Persistent rooms require an active Together subscription held by
            at least one member of the room. If no member holds one, the room
            rests for 30 days: for the first 7 days nothing changes; from day
            7 calls and games pause while the wall, journal and photos stay;
            from day 21 the room is read-only. Any member can keep the room at
            any point in that window, and can download a copy of its contents.
            At the end of the 30 days the room closes and its contents are
            deleted. Any member can also ask to close a room; the other member
            is told and the room closes 72 hours later unless one of them
            keeps it. See the Privacy policy for retention details.
          </p>
        </>
      ),
    },
    {
      id: "consumables",
      title: "Date Pack, Long Pack & time extensions",
      body: (
        <>
          <p>
            The <span className="text-cream/90">Date Pack</span> (3 dates of up
            to 1 hour each, US$4.99) and the{" "}
            <span className="text-cream/90">Long Pack</span> (5 dates of up to 2
            hours each, US$9.99), together with any in-session paid time
            extensions, are one-time consumable purchases — not subscriptions and
            they do not auto-renew. Prices are shown in US dollars or the
            equivalent in your local currency at checkout.
          </p>
          <p>
            On iOS, payment is charged to your Apple ID account when you confirm
            the purchase. Consumables are used up as you spend the dates, hours,
            or extensions they contain. Once granted they are non-refundable and
            cannot be restored — including if you sign in on another device or
            delete and reinstall the app — except where a refund is required by
            law. Refund requests for any App Store purchase are handled by Apple,
            not by us.
          </p>
          <p>
            Purchases made through the App Store are also governed by Apple's
            applicable terms (including the Apple Media Services Terms and
            Conditions). If anything here conflicts with Apple's terms for a
            purchase made through Apple, Apple's terms govern that transaction.
          </p>
        </>
      ),
    },
    {
      id: "your-content",
      title: "Your content",
      body: (
        <p>
          You own the messages, photos, journal entries, and other content you
          create on {BRAND_NAME}. By posting content into a room, you grant us a
          limited, non-exclusive licence to host, transmit, and display that
          content to the other participants in that room and to operate the
          service. We don't use your content for advertising and we don't sell
          it.
        </p>
      ),
    },
    {
      id: "reporting",
      title: "Reporting and moderation",
      body: (
        <p>
          You can report behaviour or content from within the app. We may
          review reported messages, captures, or media to keep the service
          safe. We may remove content or restrict accounts at our reasonable
          discretion when there is a credible safety, legal, or
          terms-of-service concern.
        </p>
      ),
    },
    {
      id: "chaperon",
      title: "Chaperon (AI safety layer)",
      body: (
        <>
          <p>
            Chaperon is an optional feature you can switch on during a one-off
            date. When on, an automated system processes the call audio to
            surface private safety cues, and — with the paid Coach option —
            conversational suggestions. How it handles data is described in the
            Privacy policy. By using it you agree that:
          </p>
          <ul className="mt-3 list-disc pl-5 space-y-2 marker:text-primary/60">
            <li>
              <span className="text-cream/90">It is an aid, not a
              guarantee.</span> Chaperon is automated, can miss things, and can
              be wrong. It does not make the other person safe or trustworthy,
              it is not a monitoring or emergency service, and it is not legal,
              medical, psychological, or other professional advice. You remain
              responsible for your own decisions, and {BRAND_NAME} is not a
              substitute for emergency services.
            </li>
            <li>
              <span className="text-cream/90">You must have the right to use
              it.</span> Chaperon processes the other participant's voice as well
              as yours. You are responsible for using it lawfully, which in some
              places means only with the other person's knowledge or consent.
              Turning it on confirms you may lawfully do so.
            </li>
            <li>
              <span className="text-cream/90">Coach is in beta.</span> The Coach
              option is offered free while in beta, may change or be withdrawn,
              and your feedback on cues may be used to improve the feature.
            </li>
            <li>
              To the maximum extent permitted by law, we are not liable for
              actions you take, or don't take, in reliance on a Chaperon cue or
              on its silence.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "termination",
      title: "Termination",
      body: (
        <p>
          You can close your account at any time from Settings. We can suspend
          or terminate your account immediately if you breach these terms or if
          continued access would put other users or the service at risk. When
          your account is closed, your data is handled according to the Privacy
          policy.
        </p>
      ),
    },
    /* TODO(legal): jurisdiction-specific consumer-rights language may
        be required; have counsel confirm before launch. */
    {
      id: "disclaimers",
      title: "Disclaimers",
      body: (
        <p>
          {BRAND_NAME} is provided on an "as is" and "as available" basis. We do
          our best to keep the service running and to deliver real-time audio
          and video at good quality, but we do not warrant that it will be
          uninterrupted, error-free, or that it will meet every expectation.
          {" "}
          {BRAND_NAME} is not a substitute for emergency services. Automated
          features, including the Chaperon safety layer, are provided as an aid
          only and are not guaranteed to detect or prevent any particular
          behaviour — see &ldquo;Chaperon (AI safety layer)&rdquo;.
        </p>
      ),
    },
    /* TODO(legal): confirm enforceability of liability cap in target
        jurisdictions; some consumer-protection regimes carve out
        non-waivable damages. */
    {
      id: "liability",
      title: "Limitation of liability",
      body: (
        <p>
          To the maximum extent permitted by law, {BRAND_NAME} and the team
          behind it are not liable for indirect, incidental, or consequential
          damages arising from your use of the service. Our total liability for
          any claim relating to the service is capped at the amount you paid us
          in the twelve months before the claim.
        </p>
      ),
    },
    /* Governing law: Canada, matching the operating entity Wired
        Intelligence Ltd. A DateRoom-specific US entity is planned; revisit
        this jurisdiction when that entity is established. */
    {
      id: "governing-law",
      title: "Governing law and disputes",
      body: (
        <p>
          These terms are governed by the laws of Canada, and
          the courts of Canada have non-exclusive jurisdiction
          over any dispute, unless a mandatory consumer-protection law in your
          place of residence says otherwise. We'd prefer to resolve issues by
          email first — write to{" "}
          <a className="text-primary hover:underline" href={`mailto:${LEGAL_EMAIL}`}>
            {LEGAL_EMAIL}
          </a>{" "}
          and we'll do our best to make it right.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: (
        <p>
          We may update these terms over time. We'll post the new version here
          and move the date below. If a change is material, we'll also flag it
          in the app. Continuing to use {BRAND_NAME} after a change means you
          accept the new terms.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Questions, concerns, or feedback?{" "}
          <a className="text-primary hover:underline" href={`mailto:${LEGAL_EMAIL}`}>
            {LEGAL_EMAIL}
          </a>
          .
        </p>
      ),
    },
  ];

  return (
    <LegalShell
      englishOnly
      eyebrow="Terms of service"
      title="Terms of service"
      intro={`The agreement between you and ${BRAND_NAME} when you use the service.`}
      lastUpdated={LAST_UPDATED}
      sections={sections}
      crossLink={{ to: "/privacy", label: "Privacy policy" }}
    />
  );
}
