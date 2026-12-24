
import { tx } from "@/i18n/tx";
export type ConnectionIntent = "playful" | "heartfelt" | "electric" | "reconnect";

export function connectionIntentLabel(id: ConnectionIntent): string {
  switch (id) {
    case "electric":
      return tx("Electric · brave flirt");
    case "reconnect":
      return tx("Reconnect · soften");
    case "playful":
      return "Playful";
    case "heartfelt":
      return "Heartfelt";
  }
}
