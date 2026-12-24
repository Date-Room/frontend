/**
 * One night, told back to the squad.
 *
 * George: "I noticed that recaps are only available to squad room owners..
 * but I think we need to make it available to members as well."
 *
 * The server never restricted it — the recap endpoint calls
 * `require_member`, so every member could always have read this. There was
 * no way IN from either client: a squad room is persistent, so it never
 * appears among Home's ended rooms, and the lobby listed nights as plain
 * rows with nothing to open. This is that way in, and it is the same for
 * everyone in the squad.
 *
 * Shape follows how people actually retell a night: who won, the names the
 * squad earned, then the two or three things that were funny — not a table
 * of event counts.
 */
import { tx, uiLocale, useLang } from "@/i18n/tx";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Quote, Trophy } from "lucide-react";
import { PersonLabel } from "@/components/PersonLabel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SQUAD_GAMES } from "@/lib/squadGames";
import { getSquadNightRecap, type SquadNightRecap } from "@/lib/squad";
import { cn } from "@/lib/utils";

const GAME_NAMES: Record<string, string> = Object.fromEntries(
  Object.values(SQUAD_GAMES).map((g) => [g.id, g.label]),
);

const PLACE = ["1st", "2nd", "3rd"];

function nightDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(uiLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function NightRecapBody({
  recap,
  selfName,
  onPlan,
}: {
  recap: SquadNightRecap;
  selfName?: string | null;
  /** A quiet night's next step. Left out, the words stand alone. */
  onPlan?: () => void;
}) {
  useLang();
  const scores = [...recap.scores].sort((a, b) => b.points - a.points);
  const played = Object.entries(recap.games).sort((a, b) => b[1] - a[1]);
  const nothingHappened = recap.rounds === 0 && scores.every((s) => s.points === 0);

  if (nothingHappened) {
    return (
      <div className="space-y-5">
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          {tx("You were here, but nobody started a game. Play one next time and this page keeps the scores and the best lines.")}
        </p>
        {onPlan && (
          <button type="button" onClick={onPlan} className="lp-btn lp-btn-small focus-ring">
            {tx("Plan the next night")}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {scores.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[13px] text-primary/85">
            {tx("How it finished")}
          </h3>
          <ol className="space-y-1.5">
            {scores.map((s, i) => (
              <li
                key={s.participant_id}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2",
                  i === 0 ? "bg-primary/15" : "bg-white/[0.03]",
                )}
              >
                <span className="w-8 shrink-0 font-serif font-medium text-sm text-primary">
                  {tx(PLACE[i]) ?? `${i + 1}th`}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-cream">
                  <PersonLabel name={s.name} isMe={!!selfName && s.name === selfName} />
                </span>
                <span className="text-[15px] font-bold tabular-nums text-cream">
                  {s.points}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {recap.lore.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[13px] text-primary/85">
            {tx("Squad lore")}
          </h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {recap.lore.map((l) => (
              <li
                key={`${l.key}-${l.participant_id}`}
                className="flex items-start gap-2 rounded-xl bg-white/[0.03] px-3 py-2"
              >
                <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 text-sm">
                  <span className="block truncate text-cream">{l.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {tx(l.title)}
                    {l.count > 1 ? ` · ${l.count}×` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recap.highlights.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[13px] text-primary/85">
            {tx("Moments")}
          </h3>
          <ul className="space-y-2">
            {recap.highlights.map((h, i) => (
              <li key={`${h.game}-${h.kind}-${i}`} className="space-y-1 rounded-xl bg-white/[0.03] px-3 py-2.5">
                <p className="text-sm leading-relaxed text-cream">{h.line}</p>
                {h.quote && (
                  <p className="flex items-start gap-1.5 text-sm italic leading-relaxed text-muted-foreground">
                    <Quote className="mt-1 h-3 w-3 shrink-0" aria-hidden />
                    {h.quote}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {tx(GAME_NAMES[h.game]) ?? h.game}
                  {h.card ? ` · ${h.card}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {played.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {recap.rounds} {recap.rounds === 1 ? tx("round") : tx("rounds")} ·{" "}
          {played.map(([g, c]) => `${tx(GAME_NAMES[g] ?? g)}${c > 1 ? ` ×${c}` : ""}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

/** The recap of one night, in a dialog. `number` null = the latest night. */
export function NightRecapDialog({
  roomId,
  number,
  selfName,
  onClose,
  onPlan,
}: {
  roomId: string;
  number: number | null;
  selfName?: string | null;
  onClose: () => void;
  onPlan?: () => void;
}) {
  useLang();
  const open = number != null;
  const recap = useQuery({
    queryKey: ["squad-night-recap", roomId, number],
    queryFn: () => getSquadNightRecap(roomId, number ?? undefined),
    enabled: open,
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif font-medium text-2xl">
            {tx("Night {{number}}", { number: number ?? "" })}
          </DialogTitle>
          <DialogDescription>
            {recap.data ? nightDate(recap.data.night.started_at) : tx("Loading the night…")}
          </DialogDescription>
        </DialogHeader>
        {recap.isPending && (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label={tx("Loading")} />
          </div>
        )}
        {recap.isError && (
          <p className="py-6 text-sm text-muted-foreground">
            {tx("This night's recap isn't available any more.")}
          </p>
        )}
        {recap.data && <NightRecapBody recap={recap.data} selfName={selfName} onPlan={onPlan} />}
      </DialogContent>
    </Dialog>
  );
}
