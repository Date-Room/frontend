/**
 * Planning the next night, between nights. Anyone suggests 1 to 3 times;
 * everyone ticks what works; the plan decides when everyone has answered
 * (or after 24 hours). Every time shows in the viewer's own clock with the
 * squad's other clocks underneath. The decided time starts the night on
 * its own once two people are in (SquadRoom does that).
 */
import { tx, useLang } from "@/i18n/tx";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  answerSquadPlan,
  browserTimeZone,
  getSquadPlan,
  proposeSquadPlan,
  squadErrorText,
  type SquadPlanView,
} from "@/lib/squad";
import { dayTime, otherClocks, suggestedTime, toLocalInput } from "@/lib/squadRoom";
import { cn } from "@/lib/utils";

export function SquadPlanCard({
  roomId,
  selfParticipantId,
  askKey = 0,
}: {
  roomId: string;
  selfParticipantId: string | null;
  /** Each new value brings the planner into view, and opens the form when
   *  there is nothing planned to look at yet. */
  askKey?: number;
}) {
  useLang();
  const qc = useQueryClient();
  const key = ["squad-plan", roomId];
  const plan = useQuery({ queryKey: key, queryFn: () => getSquadPlan(roomId), refetchInterval: 30_000 });
  const [proposing, setProposing] = useState(false);
  const myTz = browserTimeZone();

  const setView = (v: SquadPlanView) => qc.setQueryData(key, v);
  const answer = useMutation({
    mutationFn: (ids: string[]) => answerSquadPlan(roomId, ids),
    onSuccess: setView,
    onError: (e) => toast.error(squadErrorText(e, tx("That didn't save. Try again."))),
  });

  const v = plan.data;
  const cardRef = useRef<HTMLElement>(null);
  const handledAsk = useRef(askKey);
  const loaded = Boolean(v);
  const nothingPlanned = Boolean(v && !v.next_night_at && v.plan?.status !== "open");
  useEffect(() => {
    if (handledAsk.current === askKey || !loaded) return;
    handledAsk.current = askKey;
    if (nothingPlanned) setProposing(true);
    const el = cardRef.current;
    if (!el) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ behavior: calm ? "auto" : "smooth", block: "start" });
  }, [askKey, loaded, nothingPlanned]);

  if (!v) {
    return (
      <section className="editorial-card flex justify-center p-6">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label={tx("Loading the plan")} />
      </section>
    );
  }
  const poll = v.plan?.status === "open" ? v.plan : null;
  const clocks = (iso: string) => otherClocks(iso, v.members, myTz, selfParticipantId);

  return (
    <section ref={cardRef} tabIndex={-1} aria-label={tx("Next night")} className="scroll-mt-2 space-y-2.5 outline-none">
      <div className="flex min-h-9 items-center gap-2 px-1">
        <h2 className="lp-serif flex-1 whitespace-nowrap text-xl text-cream">{tx("Next night")}</h2>
        {!proposing && (
          <button
            type="button"
            onClick={() => setProposing(true)}
            className="focus-ring rounded-full border border-white/[0.12] px-3 py-1.5 text-sm text-cream hover:bg-white/[0.06]"
          >
            {v.next_night_at || poll ? tx("New times") : tx("Plan it")}
          </button>
        )}
      </div>

      <div className="editorial-card p-5">
      {proposing ? (
        <ProposeForm
          roomId={roomId}
          onDone={(view) => {
            if (view) setView(view);
            setProposing(false);
          }}
        />
      ) : poll ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{tx("Tick every time that works for you.")}</p>
          <ul className="space-y-2">
            {poll.options.map((o) => {
              const on = poll.my_option_ids.includes(o.id);
              const names = o.ticked_by
                .map((pid) => v.members.find((m) => m.participant_id === pid)?.display_name)
                .filter(Boolean);
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={answer.isPending}
                    onClick={() =>
                      answer.mutate(on ? poll.my_option_ids.filter((x) => x !== o.id) : [...poll.my_option_ids, o.id])
                    }
                    className={cn(
                      "focus-ring flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-start transition-colors",
                      on ? "border-primary/60 bg-primary/15" : "border-white/[0.08] bg-card/30 hover:border-primary/25",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                        on ? "border-primary bg-fill text-primary-foreground" : "border-white/25",
                      )}
                    >
                      {on && <Check className="h-3.5 w-3.5" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-cream">{dayTime(o.starts_at)}</span>
                      {clocks(o.starts_at).map((line) => (
                        <span key={line} className="block text-xs text-muted-foreground">
                          {line}
                        </span>
                      ))}
                      {names.length > 0 && (
                        <span className="mt-1 block text-xs text-primary/90">{tx("Works for {{join}}", { join: names.join(", ") })}</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>
              {tx("{{answered}} of {{members}} answered · decides when everyone has, or {{dayTime}}", { answered: poll.answered.length, members: v.members.length, dayTime: dayTime(poll.locks_at) })}
            </span>
            {poll.my_option_ids.length > 0 || !poll.answered.includes(selfParticipantId ?? "") ? (
              <button
                type="button"
                onClick={() => answer.mutate([])}
                className="focus-ring rounded text-cream/80 underline-offset-2 hover:underline"
              >
                {tx("None of these work")}
              </button>
            ) : null}
          </div>
        </div>
      ) : v.next_night_at ? (
        <div className="space-y-1">
          <p className="text-lg font-semibold text-cream">{dayTime(v.next_night_at)}</p>
          {clocks(v.next_night_at).map((line) => (
            <p key={line} className="text-sm text-muted-foreground">
              {line}
            </p>
          ))}
          <p className="pt-1 text-xs text-muted-foreground">
            {tx("It starts on its own at that time once two of you are in the room.")}
          </p>
        </div>
      ) : (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {v.plan?.status === "no_time"
            ? tx("No time worked for everyone last round. Suggest a few more.")
            : tx("Nothing planned yet. Suggest up to three times and everyone ticks what works.")}
        </p>
      )}
      </div>
    </section>
  );
}

function ProposeForm({ roomId, onDone }: { roomId: string; onDone: (v: SquadPlanView | null) => void }) {
  useLang();
  const [times, setTimes] = useState<string[]>(() => [toLocalInput(suggestedTime(new Date()))]);
  const propose = useMutation({
    mutationFn: () =>
      proposeSquadPlan(
        roomId,
        times.filter(Boolean).map((t) => new Date(t).toISOString()),
      ),
    onSuccess: (v) => {
      toast.success(tx("Sent to the squad."));
      onDone(v);
    },
    onError: (e) => toast.error(squadErrorText(e, tx("Those times didn't save. Try again."))),
  });

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        propose.mutate();
      }}
    >
      <p className="text-sm text-muted-foreground">{tx("Up to three times, in your own clock.")}</p>
      {times.map((t, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="datetime-local"
            aria-label={tx("Time {{iValue}}", { iValue: i + 1 })}
            value={t}
            min={toLocalInput(new Date())}
            onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))}
            className="auth-input focus-ring flex-1"
          />
          {times.length > 1 && (
            <button
              type="button"
              aria-label={tx("Remove this time")}
              onClick={() => setTimes(times.filter((_, j) => j !== i))}
              className="focus-ring rounded-full p-2 text-muted-foreground hover:text-cream"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      ))}
      {times.length < 3 && (
        <button
          type="button"
          onClick={() => setTimes([...times, ""])}
          className="focus-ring inline-flex items-center gap-1.5 rounded-lg text-sm text-primary hover:underline"
        >
          <Plus className="h-4 w-4" aria-hidden /> {" "}{tx("Another time")}
        </button>
      )}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={() => onDone(null)}
          className="focus-ring flex-1 rounded-full border border-white/[0.12] py-3 text-sm text-cream hover:bg-white/[0.06]"
        >
          {tx("Cancel")}
        </button>
        <button
          type="submit"
          disabled={propose.isPending || !times.some(Boolean)}
          className="btn-primary focus-ring flex flex-1 items-center justify-center gap-2 rounded-full py-3 text-sm font-semibold"
        >
          {propose.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {tx("Send to the squad")}
        </button>
      </div>
    </form>
  );
}
