/**
 * /squad/new: enter a Squad room after beta access. Seats come from the
 * access request (not asked again). Creates the room on first entry, then
 * opens it.
 */
import { tx, txRich, useLang } from "@/i18n/tx";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Loader2, Users } from "lucide-react";
import { FormSkeleton } from "@/components/skeletons/AppSkeletons";
import { SquadBetaShell } from "@/components/squad/SquadBetaShell";
import { ApiError } from "@/lib/api";
import { listMyRooms } from "@/lib/rooms";
import {
  SQUAD_SEATS,
  createSquadRoom,
  getSquadBeta,
  SQUAD_PLAN_OPTIONS,
  squadIsLive,
  squadSeatsFromBeta,
  type SquadPlan,
} from "@/lib/squad";
import { cn } from "@/lib/utils";

const OPEN_SQUAD_STATES = new Set(["created", "waiting", "live", "active"]);

/** Pure: what to tell someone when opening the room didn't work. */
export function createErrorMessage(e: unknown): { text: string; requestAccess?: boolean } {
  if (e instanceof ApiError) {
    const code = (e.body as { detail?: { error?: string } } | undefined)?.detail?.error;
    if (code === "squad_access_required") {
      return { text: tx("Squad is invite-only for now."), requestAccess: true };
    }
    if (code === "squad_seats_invalid") {
      const said = (e.body as { detail?: { message?: string } } | undefined)?.detail?.message;
      return { text: said ?? tx("That's more seats than a squad room takes right now. Pick fewer.") };
    }
    if (code === "squad_unavailable" || e.status === 404) {
      return { text: tx("Squad rooms aren't open yet. We'll email you the moment they are.") };
    }
    if (e.status === 401) {
      return { text: tx("Your session doesn't match this environment. Sign in again and retry.") };
    }
  }
  return { text: tx("We couldn't open the room just now. Try again in a moment.") };
}

function planSummary(plans: SquadPlan[]): string | null {
  if (plans.length === 0) return null;
  const labels = plans
    .map((id) => tx(SQUAD_PLAN_OPTIONS.find((o) => o.id === id)?.label))
    .filter(Boolean) as string[];
  if (labels.length === 0) return null;
  if (labels.length === 1) return labels[0];
  return tx("{{labels}} + {{length}} more", { labels: labels[0], length: labels.length - 1 });
}

export default function SquadNew() {
  useLang();
  const navigate = useNavigate();
  const beta = useQuery({ queryKey: ["squad-beta"], queryFn: getSquadBeta });
  const live = squadIsLive(beta.data);
  const canHaveRoom = live || beta.data?.status === "granted";
  const rooms = useQuery({
    queryKey: ["my-rooms"],
    queryFn: listMyRooms,
    enabled: canHaveRoom,
    staleTime: 10_000,
  });

  const existingSquad = useMemo(
    () => rooms.data?.find((r) => r.room_kind === "squad" && OPEN_SQUAD_STATES.has(r.state)),
    [rooms.data],
  );

  const seatsFromRequest = beta.data ? squadSeatsFromBeta(beta.data) : 4;
  const [seats, setSeats] = useState(4);
  const [name, setName] = useState("");

  const enter = useMutation({
    mutationFn: async () => {
      if (existingSquad) return existingSquad;
      if (live) return createSquadRoom({ seats, name });
      return createSquadRoom({ seats: seatsFromRequest, name: "" });
    },
    onSuccess: (room) => navigate(`/squad/room/${room.id}`, { replace: true }),
  });

  const error = enter.error ? createErrorMessage(enter.error) : null;
  const notIn = Boolean(beta.data) && !live && beta.data?.status !== "granted";
  const loading = beta.isLoading || (canHaveRoom && rooms.isLoading);

  const planLine = beta.data ? planSummary(beta.data.plans) : null;

  return (
    <SquadBetaShell
      title={existingSquad ? tx("Your squad room") : live ? tx("Open your squad room") : tx("Enter your squad room")}
      description={
        existingSquad
          ? tx("Your room is open. Start a night when two of you are here.")
          : live
            ? tx("Pick how many seats you want on a night, name the room if you like, then buy nights when you are ready to start.")
            : tx("One room for your people, wherever they are. It stays open between nights, and your first 2-hour night is on us.")
      }
    >
      {loading && (
        <FormSkeleton lines={3} />
      )}
      {!loading && notIn && (
        <div className="editorial-card space-y-4 p-6 text-center sm:p-8 sm:text-start">
          <p className="text-sm text-muted-foreground">{tx("Squad is invite-only for now.")}</p>
          <Link
            to="/squad"
            className="btn-primary focus-ring inline-block rounded-full px-5 py-2.5 text-sm font-semibold"
          >
            {tx("Request access")}
          </Link>
        </div>
      )}
      {!loading && live && !existingSquad && (
        <form
          className="editorial-card space-y-6 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            enter.mutate();
          }}
        >
          <fieldset className="space-y-2.5">
            <legend className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Users className="h-3 w-3" aria-hidden /> {" "}{tx("How many seats, you included")}
            </legend>
            <div className="grid grid-cols-5 gap-2">
              {SQUAD_SEATS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={seats === n}
                  onClick={() => setSeats(n)}
                  className={cn(
                    "focus-ring h-12 rounded-2xl border text-lg font-semibold",
                    seats === n
                      ? "border-primary/60 bg-primary/15 text-cream"
                      : "border-white/[0.08] bg-card/30 text-cream/80",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block space-y-1.5 text-[13px] text-muted-foreground">
            {txRich("Name your room <s>(optional)</s>", { s: (c) => <span className="">{c}</span> })}
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tx("Friday with the girls")}
              maxLength={120}
              className="auth-input focus-ring mt-1"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-rose-300">
              {tx(error.text)}
            </p>
          )}
          <button
            type="submit"
            disabled={enter.isPending}
            className="btn-primary focus-ring flex w-full items-center justify-center gap-2 py-4 font-semibold"
          >
            {enter.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {tx("Open the room")}
          </button>
        </form>
      )}
      {!loading && beta.data && !notIn && (!live || existingSquad) && (
        <div className="editorial-card overflow-hidden">
          <div className="space-y-1 border-b border-white/[0.06] bg-white/[0.02] px-6 py-5">
            {live ? (
              <p className="text-sm font-medium text-cream">{tx("Your squad room is open")}</p>
            ) : beta.data.group_size != null && beta.data.group_size >= 2 ? (
              <p className="text-sm font-medium text-cream">
                {tx("{{group_size}} people · {{seatsFromRequest}} seats on the call", { group_size: beta.data.group_size, seatsFromRequest })}
              </p>
            ) : (
              <p className="text-sm font-medium text-cream">{tx("Your squad room is ready")}</p>
            )}
            {!live && (
              <p className="text-sm text-muted-foreground">{tx("From your beta request — no need to pick this again.")}</p>
            )}
          </div>

          {(beta.data.city || planLine) && (
            <dl className="grid gap-3 px-6 py-4 text-sm sm:grid-cols-2">
              {beta.data.city && (
                <div>
                  <dt className="text-xs text-muted-foreground">{tx("Where")}</dt>
                  <dd className="mt-1 font-medium text-cream">{beta.data.city}</dd>
                </div>
              )}
              {planLine && (
                <div>
                  <dt className="text-xs text-muted-foreground">{tx("Plans")}</dt>
                  <dd className="mt-1 font-medium text-cream">{planLine}</dd>
                </div>
              )}
            </dl>
          )}

          <div className="space-y-4 px-6 pb-6 pt-2">
            {error && (
              <div role="alert" className="space-y-2 text-sm text-rose-300">
                <p>{tx(error.text)}</p>
                {error.requestAccess && (
                  <Link to="/squad" className="text-primary hover:underline">
                    {tx("Request access")}
                  </Link>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={enter.isPending}
              onClick={() => enter.mutate()}
              className={cn(
                "btn-primary focus-ring flex w-full items-center justify-center gap-2 py-4 text-base font-semibold",
              )}
            >
              {enter.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <ArrowRight className="h-4 w-4" aria-hidden />
              )}
              {tx("Enter room")}
            </button>
          </div>
        </div>
      )}
    </SquadBetaShell>
  );
}