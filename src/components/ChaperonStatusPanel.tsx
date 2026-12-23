import { tx, useLang } from "@/i18n/tx";
import { useState } from "react";
import { Check, ChevronRight, ChevronUp, Loader2, Minus, X } from "lucide-react";
import type { AgentStatus, ChaperonStatus, TrackStatus } from "@/hooks/useChaperon";
import { cn } from "@/lib/utils";

// Quiet when healthy, specific when not: the chip carries the four stage dots
// only while a stage is unhealthy, and this panel (with the sentence, the
// rows and the diagnostics) is one tap behind it. Nothing is removed.
export const CHAPERON_STATUS_DEFAULT_OPEN = false;

export type RowState = "ok" | "bad" | "pending" | "unknown";

export function Indicator({ state }: { state: RowState }) {
  useLang();
  if (state === "ok")
    return <Check className="h-3.5 w-3.5 text-emerald-400" aria-label={tx("working")} />;
  if (state === "bad") return <X className="h-3.5 w-3.5 text-rose-400" aria-label={tx("not working")} />;
  if (state === "pending")
    return <Loader2 className="h-3.5 w-3.5 animate-spin text-amber" aria-label={tx("connecting")} />;
  return <Minus className="h-3.5 w-3.5 text-white/30" aria-label={tx("unknown")} />;
}

function Row({ label, state }: { label: string; state: RowState }) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span
        className={cn(
          "text-label",
          state === "bad" ? "text-rose-200" : "text-white/70",
        )}
      >
        {label}
      </span>
      <Indicator state={state} />
    </div>
  );
}

/** A track is "ok" when audio is flowing, "bad" when the agent subscribed but
 *  no audio is arriving (the real fault — the other person can hear you but the
 *  agent can't), "pending" while we haven't heard about it yet. */
function trackState(track: TrackStatus, agentConnected: boolean): RowState {
  if (!agentConnected) return "unknown";
  if (track === null) return "pending";
  if (track.receivingAudio) return "ok";
  return track.subscribed ? "bad" : "pending";
}

/** Pure: the stage dots and one sentence for the chip and the panel header. */
export function healthSummary(
  status: ChaperonStatus,
  agent: AgentStatus,
  remoteName = "them",
): { healthy: boolean; states: RowState[]; sentence: string } {
  const agentState: RowState = agent.connected ? "ok" : "pending";
  const you = trackState(agent.you, agent.connected);
  const them = trackState(agent.them, agent.connected);
  const judge: RowState = !agent.connected ? "unknown" : agent.judgeOk ? "ok" : "bad";
  const states = [agentState, you, them, judge];
  if (status === "off") return { healthy: true, states, sentence: "" };
  if (!agent.connected) return { healthy: false, states, sentence: "Connecting…" };
  if (them === "bad" && you === "bad")
    return { healthy: false, states, sentence: tx("Not hearing either of you yet.") };
  if (them === "bad") return { healthy: false, states, sentence: tx("Not hearing {{remoteName}} yet.", { remoteName }) };
  if (you === "bad") return { healthy: false, states, sentence: tx("Not hearing you yet.") };
  if (judge === "bad") return { healthy: false, states, sentence: tx("Coaching paused. Retrying.") };
  return { healthy: true, states, sentence: "" };
}

/**
 * The honest in-call status: one row per pipeline stage, so you can see at a
 * glance which part is working and, when something breaks, exactly where — per
 * person. A tap opens a diagnostics drawer with counts and the last error, so a
 * problem is self-service to read out instead of pulling server logs.
 *
 * Collapse is CONTROLLED by the parent (`open`/`onToggle`): ChaperonMount
 * auto-collapses it when a whisper lands so diagnostics never crowd out the
 * coach. Collapsed, it is a slim chip of the same four indicators — a bad
 * stage stays visible as a red mark, which is the cue to expand.
 */
export function ChaperonStatusPanel({
  status,
  agent,
  remoteName = "them",
  open,
  onToggle,
}: {
  status: ChaperonStatus;
  agent: AgentStatus;
  remoteName?: string;
  open: boolean;
  onToggle: () => void;
}) {
  useLang();
  const [detailsOpen, setDetailsOpen] = useState(false);

  const agentState: RowState = agent.connected ? "ok" : "pending";
  const judgeState: RowState = !agent.connected
    ? "unknown"
    : agent.judgeOk
      ? "ok"
      : "bad";

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={tx("Expand chaperon status")}
        title={tx("Agent · hearing you · hearing them · coaching")}
        className="flex w-fit items-center gap-1.5 rounded-full border border-white/10 bg-black/70 px-2.5 py-1 backdrop-blur transition hover:bg-black/80"
      >
        <Indicator state={agentState} />
        <Indicator state={trackState(agent.you, agent.connected)} />
        <Indicator state={trackState(agent.them, agent.connected)} />
        <Indicator state={judgeState} />
        <ChevronRight className="h-3 w-3 text-white/40" aria-hidden />
      </button>
    );
  }

  const summary = healthSummary(status, agent, remoteName);
  return (
    <div className="w-56 rounded-xl border border-white/10 bg-black/70 px-3 py-2 backdrop-blur">
      <button
        type="button"
        onClick={onToggle}
        aria-label={tx("Collapse chaperon status")}
        className="mb-0.5 flex w-full items-center justify-between text-label font-semibold text-white/40 transition hover:text-white/70"
      >
        {tx("How I'm doing")}
        <ChevronUp className="h-3 w-3" aria-hidden />
      </button>
      {summary.sentence && (
        <p className="mb-1 text-body italic leading-snug text-cream">
          {tx(summary.sentence)}
        </p>
      )}
      <Row label={agent.connected ? tx("Agent connected") : tx("Connecting to agent…")} state={agentState} />
      <Row label={tx("Hearing you")} state={trackState(agent.you, agent.connected)} />
      <Row label={tx("Hearing {{remoteName}}", { remoteName })} state={trackState(agent.them, agent.connected)} />
      <Row label={tx("Coaching")} state={judgeState} />

      <button
        type="button"
        onClick={() => setDetailsOpen((v) => !v)}
        className="mt-1 flex w-full items-center gap-1 border-t border-white/10 pt-1 text-label text-white/40 transition hover:text-white/70"
      >
        <ChevronRight className={cn("h-3 w-3 transition-transform", detailsOpen && "rotate-90")} />
        {tx("Details")}
      </button>

      {detailsOpen && (
        <div className="mt-1 space-y-0.5 text-label leading-relaxed text-white/45">
          <DetailLine label={tx("you")} track={agent.you} />
          <DetailLine label={remoteName} track={agent.them} />
          {status === "connecting" && !agent.connected && (
            <div className="text-amber/80">{tx("Waiting for the agent to join…")}</div>
          )}
          {agent.lastError && (
            <div className="text-rose-300/80">{tx("Last judge error: {{lastError}}", { lastError: agent.lastError })}</div>
          )}
        </div>
      )}
    </div>
  );
}

function DetailLine({ label, track }: { label: string; track: TrackStatus }) {
  useLang();
  if (track === null) return <div>{tx("{{label}}: no report yet", { label })}</div>;
  const audio = track.receivingAudio ? tx("audio ✓") : track.subscribed ? tx("no audio") : tx("not subscribed");
  const turns = tx("{{count}} turns", { count: track.turns });
  const last = track.lastTurnSecAgo === null ? "" : tx(" · last {{lastTurnSecAgo}}s ago", { lastTurnSecAgo: track.lastTurnSecAgo });
  return (
    <div>
      {label}: {audio} · {turns}
      {last}
    </div>
  );
}
