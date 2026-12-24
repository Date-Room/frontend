/** Pure: the one line that says where your date is. In a call it is about the
 *  call; otherwise it is about the room. "Ringing" on its own read as if
 *  nobody was there, even with them sitting in the room. */
import { tx } from "@/i18n/tx";

export function partnerLine(o: { name: string; inRoom: boolean; inCall: boolean; calling: boolean }): string {
  if (o.calling) {
    if (o.inCall) return tx("With {{name}}", { name: o.name });
    return o.inRoom ? tx("{{name}} is here · ringing", { name: o.name }) : tx("Ringing {{name}}…", { name: o.name });
  }
  if (o.inCall) return tx("{{name}} is on the call", { name: o.name });
  return o.inRoom ? tx("{{name}} is here", { name: o.name }) : tx("{{name}} isn't in yet", { name: o.name });
}
