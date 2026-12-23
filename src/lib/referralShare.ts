/** Canonical marketing origin for friend invites (`/r/{code}`). */
import { tx } from "@/i18n/tx";

export const REFERRAL_SITE_ORIGIN =
  (import.meta.env.VITE_REFERRAL_BASE_URL as string | undefined)?.replace(/\/$/, "") ||
  "https://dateroom.io";

export function buildReferralShareUrl(code: string): string {
  const normalized = code.trim().toUpperCase();
  return `${REFERRAL_SITE_ORIGIN}/r/${normalized}`;
}

export function buildReferralShareMessage(shareUrl: string, inviterName?: string): string {
  const who = inviterName?.trim();
  const lead = who ? tx("{{who}} invited you to DateRoom", { who }) : tx("Join me on DateRoom");
  return tx("{{lead}} — virtual dates for two.\n\n{{shareUrl}}", { lead, shareUrl });
}
