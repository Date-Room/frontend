import { tx } from "@/i18n/tx";
import { BRAND_NAME } from "@/lib/constants";

/** Display invite ID like Zoom meeting IDs (spaced groups for easy reading). */
export function formatMeetingIdDisplay(inviteId: string): string {
  const raw = inviteId.replace(/-/g, "").toUpperCase();
  const chunks = raw.match(/.{1,4}/g);
  return chunks ? chunks.join(" ") : raw;
}

/** Plain-text block similar to Zoom “copy invitation”. */
export function buildInvitationShareText(opts: {
  recipientFirstName: string;
  shareLink: string;
  meetingIdFormatted: string;
}): string {
  const who = opts.recipientFirstName.trim() || tx("your guest");
  return [
    tx("{{BRAND_NAME}} — invitation", { BRAND_NAME }),
    "",
    tx("{{who}}, you're invited.", { who }),
    "",
    tx("Join link:"),
    opts.shareLink,
    "",
    tx("Meeting ID:"),
    opts.meetingIdFormatted,
    "",
    tx("Open the link on any device to enter the lobby."),
  ].join("\n");
}
