/**
 * /squad: the "Request access" page behind the public Squad (beta) slot.
 *
 * Squad rooms open to a few friend groups first. A signed-in person answers
 * three short questions (city, how many of you, what you'd do) and waits for
 * the team to let the group in from the admin queue. Once granted, this page
 * says so; the room itself ships later behind the same gate.
 */
import { tx, txRich, useLang } from "@/i18n/tx";
import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MapPin, Users } from "lucide-react";
import { FormSkeleton } from "@/components/skeletons/AppSkeletons";
import { SquadBetaShell } from "@/components/squad/SquadBetaShell";
import { ApiError } from "@/lib/api";
import {
  SQUAD_GROUP_SIZES,
  SQUAD_PLAN_OPTIONS,
  applySquadBeta,
  canSendSquadRequest,
  getSquadBeta,
  toggleSquadPlan,
  type SquadBetaRequest,
  type SquadBetaState,
} from "@/lib/squad";
import { cn } from "@/lib/utils";

const EMPTY: SquadBetaRequest = { city: "", group_size: 4, plans: [], note: "" };

export default function SquadRequest() {
  useLang();
  const qc = useQueryClient();
  const state = useQuery({ queryKey: ["squad-beta"], queryFn: getSquadBeta });
  const [editing, setEditing] = useState(false);

  const status = state.data?.status;
  const live = state.data?.mode === "live";
  const showForm = status === "none" || editing;

  // One enter step. Granted people used to land on a "You're in" card
  // whose only job was to send them to /squad/new, which asks again.
  if (live || status === "granted") return <Navigate to="/squad/new" replace />;

  return (
    <SquadBetaShell
      title={tx("A room for your people")}
      description={tx("Film nights, game nights and long catch-ups for 2 to 6 of you, wherever each of you is. We're opening it to a few groups first.")}
    >
      {state.isLoading && (
        <FormSkeleton />
      )}
      {state.isError && (
        <p className="editorial-card p-6 text-center text-sm text-muted-foreground sm:text-start">
          {tx("We couldn't load your request just now. Refresh to try again.")}
        </p>
      )}
      {state.data && showForm && (
        <RequestForm
          initial={state.data}
          onSent={(next) => {
            qc.setQueryData(["squad-beta"], next);
            setEditing(false);
          }}
        />
      )}
      {state.data && !showForm && <StatusCard state={state.data} onEdit={() => setEditing(true)} />}
    </SquadBetaShell>
  );
}

function StatusCard({ state, onEdit }: { state: SquadBetaState; onEdit: () => void }) {
  useLang();
  if (state.status === "declined") {
    return (
      <div className="editorial-card space-y-3 p-6">
        <h2 className="font-serif font-medium text-2xl text-cream">{tx("Not this round")}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {tx("We're keeping the first beta small. You're welcome to ask again, and we'll look at it next time we open places.")}
        </p>
        <button type="button" onClick={onEdit} className="btn-primary focus-ring rounded-full px-5 py-2.5 text-sm font-semibold">
          {tx("Ask again")}
        </button>
      </div>
    );
  }
  // pending
  const plans = SQUAD_PLAN_OPTIONS.filter((o) => state.plans.includes(o.id)).map((o) => o.label.toLowerCase());
  return (
    <div className="editorial-card space-y-4 p-6">
      <h2 className="font-serif font-medium text-2xl text-cream">{tx("You're on the list")}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {tx("We pick a spread of groups by hand. If yours is picked, you'll get an email and this page will say you're in.")}
      </p>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-white/[0.03] p-3">
          <dt className="text-[13px] text-muted-foreground">{tx("Where")}</dt>
          <dd className="mt-1 text-cream">{state.city}</dd>
        </div>
        <div className="rounded-xl bg-white/[0.03] p-3">
          <dt className="text-[13px] text-muted-foreground">{tx("How many")}</dt>
          <dd className="mt-1 text-cream">{tx("{{group_size}} of you", { group_size: state.group_size })}</dd>
        </div>
        {plans.length > 0 && (
          <div className="col-span-2 rounded-xl bg-white/[0.03] p-3">
            <dt className="text-[13px] text-muted-foreground">{tx("For")}</dt>
            <dd className="mt-1 text-cream">{plans.join(", ")}</dd>
          </div>
        )}
      </dl>
      <button type="button" onClick={onEdit} className="focus-ring rounded-lg text-sm text-primary hover:underline">
        {tx("Change my answers")}
      </button>
    </div>
  );
}

function RequestForm({ initial, onSent }: { initial: SquadBetaState; onSent: (s: SquadBetaState) => void }) {
  useLang();
  const [form, setForm] = useState<SquadBetaRequest>(EMPTY);

  // Editing a pending request starts from what was sent.
  useEffect(() => {
    if (initial.status === "pending") {
      setForm({
        city: initial.city ?? "",
        group_size: initial.group_size ?? EMPTY.group_size,
        plans: initial.plans,
        note: "",
      });
    }
  }, [initial]);

  const send = useMutation({
    mutationFn: () => applySquadBeta({ ...form, city: form.city.trim(), note: form.note.trim() }),
    onSuccess: onSent,
  });
  const error = (() => {
    if (!(send.error instanceof ApiError)) {
      return send.error ? tx("We couldn't send that. Check your connection and try again.") : null;
    }
    if (send.error.status === 422) {
      return tx("Something in the form didn't look right. Check your answers and try again.");
    }
    if (send.error.status === 401) {
      return tx("Your session doesn't match this environment. Sign in again and retry.");
    }
    return tx("We couldn't send that. Check your connection and try again.");
  })();

  return (
    <form
      className="editorial-card w-full space-y-4 p-7 sm:space-y-[1.125rem] sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSendSquadRequest(form)) send.mutate();
      }}
    >
      <section className="space-y-1.5">
        <label
          htmlFor="squad-city"
          className="flex items-center gap-2 text-[13px] text-muted-foreground"
        >
          <MapPin className="h-3 w-3" aria-hidden /> {" "}{tx("Your city")}
        </label>
        <input
          id="squad-city"
          type="text"
          value={form.city}
          onChange={(e) => setForm({ ...form, city: e.target.value })}
          placeholder={tx("Nairobi, Lagos, Casablanca, Houston...")}
          maxLength={80}
          autoComplete="address-level2"
          className="auth-input focus-ring"
          required
        />
      </section>

      <fieldset className="space-y-2.5">
        <legend className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Users className="h-3 w-3" aria-hidden /> {" "}{tx("How many share this room")}
        </legend>
        <div className="grid grid-cols-5 gap-2">
          {SQUAD_GROUP_SIZES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={form.group_size === n}
              onClick={() => setForm({ ...form, group_size: n })}
              className={cn(
                "focus-ring h-11 rounded-xl border text-base font-semibold transition-colors",
                form.group_size === n
                  ? "border-primary/60 bg-primary/15 text-cream"
                  : "border-white/[0.08] bg-card/30 text-cream/80 hover:border-primary/25",
              )}
            >
              {n}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-snug text-muted-foreground">
          {tx("A bigger circle opens another squad for the rest.")}
        </p>
      </fieldset>

      <fieldset className="space-y-2.5">
        <legend className="text-[13px] text-muted-foreground">
          {tx("What would you do together?")}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {SQUAD_PLAN_OPTIONS.map((o) => {
            const on = form.plans.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={on}
                onClick={() => setForm({ ...form, plans: toggleSquadPlan(form.plans, o.id) })}
                className={cn(
                  "focus-ring min-h-10 rounded-xl border px-2.5 text-sm transition-colors",
                  o.id === "other" && "col-span-2",
                  on
                    ? "border-primary/60 bg-primary/15 text-cream"
                    : "border-white/[0.08] bg-card/30 text-cream/80 hover:border-primary/25",
                )}
              >
                {tx(o.label)}
              </button>
            );
          })}
        </div>
      </fieldset>

      <section className="space-y-1.5">
        <label htmlFor="squad-note" className="text-[13px] text-muted-foreground">
          {txRich("Anything else? <s>(optional)</s>", { s: (c) => <span className="text-muted-foreground">{c}</span> })}
        </label>
        <textarea
          id="squad-note"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          placeholder={tx("Where are the others? How often do you get together?")}
          maxLength={500}
          rows={2}
          className="auth-input focus-ring resize-none"
        />
      </section>

      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!canSendSquadRequest(form) || send.isPending}
        className="btn-primary focus-ring flex w-full items-center justify-center gap-2 py-3.5 font-semibold"
      >
        {send.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {initial.status === "pending" ? tx("Update my request") : tx("Request access")}
      </button>
    </form>
  );
}
