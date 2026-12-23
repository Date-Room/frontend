import { useTranslation } from "react-i18next";
import { ChevronRight, History, Moon, Timer } from "lucide-react";
import { FaceMark } from "@/components/FaceMark";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import { ACTIVITY_TILES } from "@/lib/activityTiles";
import { lastVisitedLabel } from "@/lib/roomList";
import type { InviteCard, Room } from "@/lib/rooms";
import type { UserMe } from "@/lib/users";
import { cn } from "@/lib/utils";
import { DuoAvatar, SquadAvatar } from "./RoomAvatars";
import { graceLabel, roomView, type Face } from "./roomView";

type RoomProps = {
  room: Room;
  card: InviteCard | undefined;
  me: UserMe | undefined;
  /** roomId → ISO last-visited, read once by the page. */
  visits: Record<string, string>;
  /** Ticked once a minute by the page, so "14 minutes ago" stays current. */
  now: number;
  onTap: () => void;
};

/** Places at the table: a face for whoever joined, a ring for a free chair. */
function Seats({ faces, seats }: { faces: Face[]; seats: number }) {
  const { t } = useTranslation();
  const free = Math.max(0, seats - faces.length);
  return (
    <ul className="seats">
      {faces.map((face, i) => (
        <li key={i} className="seat" title={face.name || undefined}>
          <UserAvatarImg
            src={face.photo}
            alt=""
            className="h-full w-full object-cover"
            fallback={<span aria-hidden><FaceMark name={face.name} /></span>}
          />
          <span className="sr-only">{face.name}</span>
        </li>
      ))}
      {Array.from({ length: free }, (_, i) => (
        <li key={`free-${i}`} className="seat" data-free>
          <span className="sr-only">{t("app.rooms.freeSeat")}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The room you were in most recently, given its own card with the table set.
 *
 * The list below answers "which rooms do I have"; this answers "take me back
 * to the one I was just in", which is the far more common reason to be here.
 */
export function ContinueCard({ room, card, me, visits, now, onTap }: RoomProps) {
  const { t, i18n } = useTranslation();
  const v = roomView({ room, card, me, visits, now, t, lang: i18n.language });
  // A room you have never opened gets different words: "back in" would be a
  // lie, and it is the one case where this is an invitation, not a return.
  const returning = v.lastVisit != null;
  const when = returning
    ? t("app.rooms.lastHere", { when: lastVisitedLabel(v.lastVisit!, now, i18n.language) ?? t("app.rooms.justNow") })
    : t("app.rooms.unopened");
  // Alone on its card, an unnamed squad can be "Your squad" with the code
  // beside it. In a list the code stays the name: see roomView.
  const unnamedSquad = v.isSquad && !room.greeting_headline?.trim();
  const action = returning ? t("app.rooms.rejoin") : v.isSquad ? t("app.rooms.openSquad") : t("app.rooms.open");

  return (
    <section className="editorial-card continue-card">
      <div className="flex flex-col items-start gap-5 p-6 sm:p-8">
        <div className="min-w-0 max-w-full">
          <p className="text-[15px] text-primary">{v.typeLabel} · {v.roleWord}{unnamedSquad ? ` · ${v.title}` : ""}</p>
          <h2 className="lp-serif mt-1 break-words text-3xl font-medium leading-tight text-cream sm:text-4xl">{unnamedSquad ? t("app.rooms.yourSquad") : v.title}</h2>
          <p className="mt-2 text-[15px] text-muted-foreground">{v.withLine ?? t("app.rooms.justYou")}</p>
        </div>
        <Seats faces={v.faces} seats={v.seats} />
        <div className="mt-auto w-full pt-2">
          <button type="button" onClick={onTap} className="lp-btn w-full sm:w-auto">{action}</button>
          <p className="mt-3 text-sm text-muted-foreground">{v.endsLine ? `${when} · ${v.endsLine}` : when}</p>
        </div>
      </div>
      <img src={v.isSquad ? ACTIVITY_TILES.spill_tea : "/landing/table.webp"} alt="" />
    </section>
  );
}

const ROW = "focus-ring flex w-full items-center gap-3 px-4 py-3.5 text-start transition-colors hover:bg-primary/[0.07]";

function RowAvatar({ view, me }: { view: ReturnType<typeof roomView>; me: UserMe | undefined }) {
  return view.isSquad ? (
    <SquadAvatar faces={view.faces} />
  ) : (
    <DuoAvatar
      meName={me?.display_name ?? ""}
      mePhoto={me?.photo_url ?? null}
      partnerName={view.partner?.name ?? ""}
      partnerPhoto={view.partner?.photo ?? null}
    />
  );
}

export function RoomTileRow({ room, card, me, visits, now, onTap }: RoomProps) {
  const { t, i18n } = useTranslation();
  const v = roomView({ room, card, me, visits, now, t, lang: i18n.language });
  const tone = v.isPersistent ? v.lifecycle?.tone : undefined;

  return (
    <button type="button" onClick={onTap} className={ROW}>
      <RowAvatar view={v} me={me} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-cream">{v.title}</span>
        <span className="mt-0.5 block truncate text-sm text-muted-foreground">
          {[v.typeLabel, v.withLine].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5 text-[13px] text-muted-foreground">
        {tone ? (
          <span className="flex items-center gap-1.5 text-primary">
            <Moon className="h-3.5 w-3.5" aria-hidden />
            {t(
              tone === "closing"
                ? "app.rooms.closing"
                : tone === "notice"
                  ? "app.rooms.monthEnded"
                  : tone === "quiet"
                    ? "app.rooms.resting"
                    : "app.rooms.readOnly",
            )}
          </span>
        ) : v.lastVisit != null ? (
          <span className="flex items-center gap-1.5 tabular-nums">
            <History className="h-3.5 w-3.5" aria-hidden />
            {lastVisitedLabel(v.lastVisit, now, i18n.language) ?? t("app.rooms.justNow")}
          </span>
        ) : v.endsLine ? (
          <span className="flex items-center gap-1.5 tabular-nums">
            <Timer className="h-3.5 w-3.5" aria-hidden />
            {v.endsLine}
          </span>
        ) : null}
        <span className="hidden sm:block">{v.roleWord}</span>
      </span>
    </button>
  );
}

/** Same row, with how long the recap has left. */
export function RecapTileRow({ room, card, me, visits, now, onTap }: RoomProps) {
  const { t, i18n } = useTranslation();
  const v = roomView({ room, card, me, visits, now, t, lang: i18n.language });
  const left = graceLabel(room.grace_expires_at, now, t, i18n.language);
  const urgent = room.grace_expires_at
    ? new Date(room.grace_expires_at).getTime() - now < 60 * 60 * 1000
    : false;

  return (
    <button type="button" onClick={onTap} className={ROW}>
      <RowAvatar view={v} me={me} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-cream">{v.title}</span>
        <span className="mt-0.5 block truncate text-sm text-muted-foreground">{v.withLine ?? v.typeLabel}</span>
      </span>
      {left && (
        <span className={cn("shrink-0 text-[13px] tabular-nums", urgent ? "text-rose" : "text-muted-foreground")}>{left}</span>
      )}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}
