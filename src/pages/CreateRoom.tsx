import { tx, txMark, txRich, uiLocale, useLang } from "@/i18n/tx";
import type { FocusEvent, RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getSquadBeta } from "@/lib/squad";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  Pen,
  Loader2,
  Check,
  Lock,
} from "lucide-react";
import { LobbyGreetingPreview } from "@/components/LobbyGreetingPreview";
import { PageShell } from "@/components/PageShell";
import { AMBIANCE_PRESETS, PLAIN_MOOD } from "@/lib/ambiance";
import type { LobbyMood } from "@/lib/ambiance";
import { ambianceMeta } from "@/lib/ambiance";
import {
  getBillingConfig,
  getEntitlement,
  paymentRailLabel,
  type BillingConfig,
  type CheckoutReturnPaths,
  type Entitlement,
} from "@/lib/billing";
import { PaymentCheckout } from "@/components/PaymentCheckout";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/lib/api";
import { createRoom, updateRoom, type RoomPackage, type RoomPersistence } from "@/lib/rooms";
import {
  CURATABLE_ACTIVITIES,
  availableActivityIdsForPackage,
  TRY_GAME_LIMIT,
  TRY_UTILITY_IDS,
  defaultCuratedForPackage,
  isTryPackage,
  activityMeta,
  type CuratableActivityId,
} from "@/lib/roomExperience";
import { saveRoomPlanFromServer } from "@/lib/roomExperience";
import { cn } from "@/lib/utils";
import { ACTIVITY_TILES } from "@/lib/activityTiles";
import { LOBBY_PREVIEW_SCENES } from "@/lib/lobbyPreviewScenes";
import {
  billingProductForTier,
  formatTierPrice,
  type TierId,
} from "@/lib/tierPricing";

type Plan = "try" | "date_pack" | "long_pack" | "together" | "crew";

type PlanGroup = "pack" | "subscription";

type PlanMeta = {
  id: Plan;
  title: string;
  desc: string;
  persistence: RoomPersistence;
  package: RoomPackage;
  group: PlanGroup;
  /** Static "recommended" ribbon for the standout plan in its group. */
  highlight?: boolean;
};

const PLANS: PlanMeta[] = [
  {
    id: "try",
    title: txMark("Try"),
    desc: txMark("A first date, on us."),
    persistence: "session",
    package: "single_pass",
    group: "pack",
  },
  {
    id: "date_pack",
    title: txMark("Date Pack"),
    desc: txMark("For the early matches."),
    persistence: "session",
    package: "date_pack",
    group: "pack",
    highlight: true,
  },
  {
    id: "long_pack",
    title: txMark("Long Pack"),
    desc: txMark("For the ones with potential."),
    persistence: "session",
    package: "long_pack",
    group: "pack",
  },
  {
    id: "together",
    title: txMark("Together"),
    desc: txMark("A room that stays open for two."),
    persistence: "persistent",
    package: "subscription",
    group: "subscription",
    highlight: true,
  },
  {
    id: "crew",
    title: txMark("Crew"),
    desc: txMark("A room for the whole group."),
    persistence: "persistent",
    package: "subscription",
    group: "subscription",
  },
];

type Step = "plan" | "when" | "experience" | "greeting";
const STEPS: Step[] = ["plan", "when", "experience", "greeting"];
const STEP_LABELS = ["Plan", "When", "Experience", txMark("Lobby mood")] as const;
const CREATE_CHECKOUT_STORAGE_KEY = "dateroom:create:checkout-plan";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function stripeReturnPaths(plan: Plan): CheckoutReturnPaths {
  return {
    successPath: `/create?checkout=success&plan=${plan}&session_id={CHECKOUT_SESSION_ID}`,
    cancelPath: `/create?checkout=cancel&plan=${plan}`,
  };
}

// One consistent container width for every step so the layout never jumps
// between steps 1…N.
const STEP_MAX_WIDTH = "max-w-3xl lg:max-w-4xl";

function shellMaxWidth(_step: Step): string {
  return STEP_MAX_WIDTH;
}

function mainMaxWidth(step: Step): string {
  // Greeting needs extra bottom room for its floating preview on mobile.
  return step === "greeting" ? `${STEP_MAX_WIDTH} pb-36 lg:pb-28` : STEP_MAX_WIDTH;
}

export default function CreateRoom() {
  useLang();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("plan");
  // "Who's it for?" only exists for people let into the Squad beta; for
  // everyone else create is exactly what it was.
  const squadBeta = useQuery({ queryKey: ["squad-beta"], queryFn: getSquadBeta, staleTime: 60_000 });
  const squadLive = squadBeta.data?.mode === "live";
  const squadMember = squadLive || squadBeta.data?.status === "granted";
  const [who, setWho] = useState<"ask" | "special">("ask");
  const showWho = squadMember && who === "ask";
  const [selectedPlan, setSelectedPlan] = useState<Plan>("try");
  const [curatedActivities, setCuratedActivities] = useState<CuratableActivityId[]>(
    () => defaultCuratedForPackage("single_pass"),
  );
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [billingConfig, setBillingConfig] = useState<BillingConfig | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentIntent, setPaymentIntent] = useState<"plan" | "confirm">("plan");
  const [scheduledType, setScheduledType] = useState<"now" | "later">("now");
  const [scheduledDatePart, setScheduledDatePart] = useState("");
  const [scheduledTimePart, setScheduledTimePart] = useState("");
  const [headline, setHeadline] = useState("");
  const [subtext, setSubtext] = useState("");
  const [lobbyAmbiance, setLobbyAmbiance] = useState<LobbyMood>("candlelit");
  const [greetingFocus, setGreetingFocus] = useState<"headline" | "subtext" | null>(null);
  const [creating, setCreating] = useState(false);
  const greetingBlurClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduledDateInputRef = useRef<HTMLInputElement>(null);
  const scheduledTimeInputRef = useRef<HTMLInputElement>(null);

  const stepIndex = STEPS.indexOf(step);
  const progress = ((stepIndex + 1) / STEPS.length) * 100;
  const planMeta = PLANS.find((p) => p.id === selectedPlan) ?? PLANS[0];

  // Plans the user can actually use right now — the free Try session plus any
  // credits/subscription they already own. Buying more happens in the profile,
  // so the create flow never doubles as a store.
  const usablePlans = useMemo(() => {
    const byId = (id: Plan) => PLANS.find((p) => p.id === id)!;
    const list: { meta: PlanMeta; status: string }[] = [
      { meta: byId("try"), status: tx("Free · one 20-min session") },
    ];
    const e = entitlement;
    if (e) {
      if (e.date_pack_remaining > 0) {
        list.push({
          meta: byId("date_pack"),
          status: tx("1 hour each · {{date_pack_remaining}} left", { date_pack_remaining: e.date_pack_remaining }),
        });
      }
      if (e.long_pack_remaining > 0) {
        list.push({
          meta: byId("long_pack"),
          status: tx("2 hours each · {{long_pack_remaining}} left", { long_pack_remaining: e.long_pack_remaining }),
        });
      }
      if (e.has_active_subscription) {
        // A real paid subscription unlocks unlimited persistent rooms.
        if (e.account_tier === "crew") {
          list.push({ meta: byId("crew"), status: tx("Subscription active · group room") });
        } else {
          list.push({ meta: byId("together"), status: tx("Subscription active · room for two") });
        }
      } else {
        // Promo/granted Together/Crew credits — counted, one room each.
        if ((e.together_remaining ?? 0) > 0) {
          list.push({ meta: byId("together"), status: tx("Persistent room · {{together_remaining}} left", { together_remaining: e.together_remaining }) });
        }
        if ((e.crew_remaining ?? 0) > 0) {
          list.push({ meta: byId("crew"), status: tx("Group room · {{crew_remaining}} left", { crew_remaining: e.crew_remaining }) });
        }
      }
    }
    return list;
  }, [entitlement]);

  // The last usable plan is the fullest one held: Try only leads when it is alone.
  const suggestedPlan = usablePlans[usablePlans.length - 1].meta.id;

  function goManagePlans() {
    navigate("/home?tab=profile");
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [e, cfg] = await Promise.all([getEntitlement(), getBillingConfig()]);
        if (!cancelled) {
          setEntitlement(e);
          setBillingConfig(cfg);
        }
      } catch {
        /* badges optional */
      }
    })();
    const onFocus = async () => {
      try {
        const [e, cfg] = await Promise.all([getEntitlement(), getBillingConfig()]);
        if (!cancelled) {
          setEntitlement(e);
          setBillingConfig(cfg);
        }
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const scheduledDateTime = useMemo(() => {
    if (!scheduledDatePart || !scheduledTimePart) return null;
    const d = new Date(`${scheduledDatePart}T${scheduledTimePart}`);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [scheduledDatePart, scheduledTimePart]);

  const scheduleComplete = scheduledDatePart.trim() !== "" && scheduledTimePart.trim() !== "";

  const lobbyScheduledPreviewLabel = useMemo(() => {
    if (scheduledType !== "later" || !scheduledDateTime) return null;
    return new Intl.DateTimeFormat(uiLocale(), {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(scheduledDateTime);
  }, [scheduledType, scheduledDateTime]);

  function next() {
    if (stepIndex < STEPS.length - 1) setStep(STEPS[stepIndex + 1]);
  }
  function prev() {
    if (stepIndex > 0) setStep(STEPS[stepIndex - 1]);
  }

  function handleBack() {
    if (stepIndex === 0) navigate("/home");
    else prev();
  }

  const availableActivityIds = useMemo(
    () => new Set(availableActivityIdsForPackage(planMeta.package)),
    [planMeta.package],
  );

  const tryPlan = isTryPackage(planMeta.package);
  function toggleActivity(id: CuratableActivityId) {
    if (!availableActivityIds.has(id)) return;
    // Try: Watch + Music always ride along — not toggleable off.
    if (tryPlan && (TRY_UTILITY_IDS as string[]).includes(id)) return;
    setCuratedActivities((cur) => {
      if (cur.includes(id)) {
        const next = cur.filter((x) => x !== id);
        return next.length ? next : cur; // keep at least one
      }
      if (tryPlan) {
        const games = cur.filter((x) => !(TRY_UTILITY_IDS as string[]).includes(x));
        if (games.length >= TRY_GAME_LIMIT) return cur; // pick 2 — swap one out first
      }
      return [...cur, id];
    });
  }

  function purchaseRequired(plan: Plan, e: Entitlement | null): boolean {
    if (plan === "try") return false;
    if (e === null) return true;
    switch (plan) {
      case "date_pack":
        return e.date_pack_remaining <= 0;
      case "long_pack":
        return e.long_pack_remaining <= 0;
      case "together":
      case "crew":
        // A persistent room needs a real subscription OR a counted
        // Together/Crew credit (create_room debits whichever exists).
        return (
          !e.has_active_subscription &&
          (e.together_remaining ?? 0) <= 0 &&
          (e.crew_remaining ?? 0) <= 0
        );
    }
  }

  function ctaLabel(): string {
    if (!purchaseRequired(selectedPlan, entitlement)) return tx("Create room & continue");
    switch (selectedPlan) {
      case "together":
        return tx("Subscribe & create");
      case "crew":
        return tx("Subscribe to Crew & create");
      case "date_pack":
        return tx("Buy Date Pack & create");
      case "long_pack":
        return tx("Buy Long Pack & create");
      case "try":
        return tx("Create room & continue");
    }
  }

  function productForPlan(plan: Plan): "date_pack" | "long_pack" | "together" | "crew" {
    if (plan === "long_pack") return "long_pack";
    if (plan === "together") return "together";
    if (plan === "crew") return "crew";
    return "date_pack";
  }

  function paymentLabelForPlan(plan: Plan): string {
    switch (plan) {
      case "date_pack":
        return tx("Pay for Date Pack");
      case "long_pack":
        return tx("Pay for Long Pack");
      case "together":
        return tx("Subscribe to Together");
      case "crew":
        return tx("Subscribe to Crew");
      default:
        return "Continue";
    }
  }

  function paymentDialogTitle(plan: Plan): string {
    const title = PLANS.find((p) => p.id === plan)?.title ?? "Upgrade";
    const rail = billingConfig ? paymentRailLabel(billingConfig.payment_provider) : "checkout";
    if (!billingConfig?.country_code) return tx("Upgrade to {{title}}", { title });
    return tx("Pay for {{title}} with {{rail}}", { title, rail });
  }

  function handlePlanSelect(plan: Plan) {
    const meta = PLANS.find((p) => p.id === plan) ?? PLANS[0];
    setSelectedPlan(plan);
    setCuratedActivities(defaultCuratedForPackage(meta.package));

    if (entitlement === null) {
      toast.message(tx("Loading your account…"));
      return;
    }

    if (purchaseRequired(plan, entitlement)) {
      if (!billingConfig) {
        toast.error(tx("Loading billing — try again in a moment."));
        return;
      }
      sessionStorage.setItem(CREATE_CHECKOUT_STORAGE_KEY, plan);
      setPaymentIntent("plan");
      setPaymentOpen(true);
      return;
    }

    next();
  }

  const refreshBilling = useCallback(async () => {
    const [e, cfg] = await Promise.all([getEntitlement(), getBillingConfig()]);
    setEntitlement(e);
    setBillingConfig(cfg);
    await queryClient.invalidateQueries({ queryKey: ["entitlement"] });
    await queryClient.invalidateQueries({ queryKey: ["billing-config"] });
  }, [queryClient]);

  useEffect(() => {
    const checkout = searchParams.get("checkout");
    if (!checkout) return;

    let cancelled = false;
    void (async () => {
      const planParam = searchParams.get("plan") as Plan | null;
      const storedPlan = sessionStorage.getItem(CREATE_CHECKOUT_STORAGE_KEY) as Plan | null;
      const plan = planParam ?? storedPlan;

      if (plan && PLANS.some((p) => p.id === plan)) {
        const meta = PLANS.find((p) => p.id === plan)!;
        setSelectedPlan(plan);
        setCuratedActivities(defaultCuratedForPackage(meta.package));
      }

      if (checkout === "success") {
        await refreshBilling();
        let e = await getEntitlement();
        for (let i = 0; i < 6 && plan && purchaseRequired(plan, e); i += 1) {
          await sleep(2000);
          if (cancelled) return;
          e = await getEntitlement();
          setEntitlement(e);
        }
        if (!cancelled) {
          setEntitlement(e);
          toast.success(tx("Payment received — your plan is upgraded."));
          setStep("when");
        }
      } else if (checkout === "cancel") {
        toast.message(tx("Checkout cancelled — pick a plan when you're ready."));
        setStep("plan");
      }

      sessionStorage.removeItem(CREATE_CHECKOUT_STORAGE_KEY);
      setSearchParams({}, { replace: true });
    })();

    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, refreshBilling]);

  function browserTimeZone(): string | null {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {
      return null;
    }
  }

  async function createRoomAfterPlan() {
    // No guest name is collected here — the person joining sets their own name
    // (their profile name if signed in, or a typed name if anonymous).
    let scheduledFor: string | null = null;
    if (scheduledType === "later") {
      if (!scheduledDateTime) {
        toast.error(tx("Pick a date and time."));
        setStep("when");
        throw new Error("missing schedule");
      }
      scheduledFor = scheduledDateTime.toISOString();
    }

    const room = await createRoom({
      persistence: planMeta.persistence,
      package: planMeta.package,
      scheduled_for: scheduledFor,
      // The zone the host picked the time in — lets the invite say
      // "7:00 PM Nairobi time" instead of a bare UTC stamp.
      scheduled_tz: scheduledFor ? browserTimeZone() : null,
      greeting_headline: headline.trim() || null,
      greeting_subtext: subtext.trim() || null,
      curated_activity_ids: curatedActivities,
    });

    saveRoomPlanFromServer(room.id, {
      package: room.package,
      curated_activity_ids: room.curated_activity_ids ?? curatedActivities,
    });

    await updateRoom(room.id, { background_id: lobbyAmbiance });

    await queryClient.invalidateQueries({ queryKey: ["my-rooms"] });
    await queryClient.invalidateQueries({ queryKey: ["invite-card", room.code] });
    navigate(`/rooms/${room.id}/pre`);
  }

  async function handleCreate() {
    if (purchaseRequired(selectedPlan, entitlement)) {
      if (!billingConfig) {
        toast.error(tx("Loading billing — try again in a moment."));
        return;
      }
      sessionStorage.setItem(CREATE_CHECKOUT_STORAGE_KEY, selectedPlan);
      setPaymentIntent("confirm");
      setPaymentOpen(true);
      return;
    }

    setCreating(true);
    try {
      await createRoomAfterPlan();
    } catch (e) {
      if (e instanceof Error && e.message === "missing schedule") return;
      if (e instanceof ApiError && e.status === 402) {
        toast.message(tx("This room needs an active credit."));
        navigate("/paywall");
        return;
      }
      toast.error(e instanceof Error ? tx(e.message) : tx("Could not create room."));
    } finally {
      setCreating(false);
    }
  }

  async function handlePaymentComplete() {
    setPaymentOpen(false);
    try {
      await refreshBilling();
      if (paymentIntent === "confirm") {
        setCreating(true);
        await createRoomAfterPlan();
      } else {
        next();
      }
    } catch (e) {
      if (e instanceof Error && e.message === "missing schedule") {
        return;
      }
      if (e instanceof ApiError && e.status === 402) {
        toast.message(tx("This room needs an active credit."));
        navigate("/paywall");
        return;
      }
      toast.error(e instanceof Error ? tx(e.message) : tx("Could not continue."));
    } finally {
      setCreating(false);
    }
  }

  const inputClass =
    "auth-input";

  const greetingInputClass = inputClass;

  function openPickerInput(ref: RefObject<HTMLInputElement | null>) {
    const el = ref.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  }

  const pickerInputClass = cn(
    inputClass,
    "text-base py-4 pe-14 [color-scheme:dark]",
    "[&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:pointer-events-none",
  );

  function scheduleGreetingBlurClear(e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const nextTarget = e.relatedTarget as HTMLElement | null;
    if (nextTarget?.id === "greeting-headline" || nextTarget?.id === "greeting-subtext") return;
    if (greetingBlurClearRef.current) clearTimeout(greetingBlurClearRef.current);
    greetingBlurClearRef.current = setTimeout(() => {
      greetingBlurClearRef.current = null;
      const active = document.activeElement as HTMLElement | null;
      if (active?.id !== "greeting-headline" && active?.id !== "greeting-subtext") {
        setGreetingFocus(null);
      }
    }, 80);
  }

  return (
    <PageShell>
      <header className="sticky top-0 z-40 glass-subtle backdrop-blur-xl border-b border-white/[0.05]">
        <div
          className={cn(
            "mx-auto px-6 h-[3.75rem] flex items-center justify-between gap-3",
            shellMaxWidth(step),
          )}
        >
          <button
            type="button"
            onClick={handleBack}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:text-cream hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label={stepIndex === 0 ? tx("Back to home") : tx("Previous step")}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <p className="lp-serif truncate text-lg text-cream">
            {showWho ? tx("Create a room") : tx(STEP_LABELS[stepIndex])}
          </p>
          {/* Spacer to keep the title centered opposite the back button —
              the progress bar below is the single progress indicator. */}
          <span className="w-10 shrink-0" aria-hidden />
        </div>
        <div className={cn("mx-auto flex items-center gap-3 px-6", shellMaxWidth(step))}>
          <div className="h-0.5 flex-1">
            <div className="h-full rounded-full bg-primary/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#f5b45f] to-[#ffd9a0] transition-[width] duration-500 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
          <span className="shrink-0 tabular-nums text-[11px] font-medium text-muted-foreground">
            {stepIndex + 1}/{STEPS.length}
          </span>
        </div>
      </header>

      <main
        className={cn(
          "mx-auto px-6 pt-10 pb-28 relative z-10 animate-fade-in",
          mainMaxWidth(step),
        )}
      >
        {step === "plan" && showWho && (
          <div>
            <h1 className="lp-h2 text-3xl md:text-4xl leading-tight text-cream mb-6">
              {tx("Who's it for?")}
            </h1>
            <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
              <button type="button" onClick={() => setWho("special")} className="choice choice-tall">
                <img src="/landing/table.webp" alt="" />
                <span className="choice-text">
                  <span className="lp-serif text-2xl text-cream">{tx("Someone special")}</span>
                  <span className="text-[15px] text-cream/85">{tx("A date for two. Chaperon can keep you company.")}</span>
                </span>
              </button>
              <button type="button" onClick={() => navigate("/squad/new")} className="choice choice-tall">
                <img src={ACTIVITY_TILES.spill_tea} alt="" />
                <span className="choice-text">
                  <span className="lp-serif text-2xl text-cream">{tx("My squad")}</span>
                  <span className="text-[15px] text-cream/85">
                    {squadLive
                      ? tx("A room for your friends. You buy nights when you want to start one.")
                      : tx("2 to 6 friends, wherever they are. Your first night is on us.")}
                  </span>
                </span>
              </button>
            </div>
          </div>
        )}

        {step === "plan" && !showWho && (
          <div className="mx-auto max-w-4xl">
            <h1 className="mb-6 text-center font-serif font-medium text-3xl leading-tight text-cream md:text-4xl">
              {tx("Choose a plan")}
            </h1>
            <ul className="plan-tickets">
              {entitlement
                ? usablePlans.map(({ meta, status }) => {
                    const tier = meta.id as TierId;
                    const price =
                      tier === "try"
                        ? "Free"
                        : formatTierPrice(tier, billingProductForTier(tier, billingConfig?.products));
                    return (
                      <li key={meta.id} className="lp-ticket-hold">
                        <div className="lp-paper lp-ticket">
                          <h2 className="lp-serif text-2xl">{tx(meta.title)}</h2>
                          <p className="mt-2 text-[15px] text-[#5a4636]">{tx(meta.desc)}</p>
                          <p className="flex-1 text-[15px] text-[#5a4636]">{status}</p>
                          <p className="lp-price mt-6 text-[34px]">{price}</p>
                          <button
                            type="button"
                            data-suggested={meta.id === suggestedPlan || undefined}
                            onClick={() => handlePlanSelect(meta.id)}
                            className="lp-ticket-cta"
                          >
                            {tx("Use {{title}}", { title: tx(meta.title) })}
                          </button>
                        </div>
                      </li>
                    );
                  })
                : [0, 1].map((i) => (
                    <li key={i} className="h-[15rem] animate-pulse rounded-xl bg-primary/10 motion-reduce:animate-none" />
                  ))}
            </ul>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              <button type="button" onClick={goManagePlans} className="lp-btn-line">
                {tx("See all plans")}
              </button>
              {!squadMember && (
                <Link to={squadLive ? "/squad/new" : "/squad"} className="lp-link text-cream">
                  {squadLive ? tx("Open a squad room") : tx("Ask for a squad room, for 2 to 6 friends")}
                </Link>
              )}
            </div>
          </div>
        )}

        {step === "when" && (
          <div>
            <h1 className="lp-h2 text-3xl md:text-4xl leading-tight text-cream mb-3">
              {tx("When should it start?")}
            </h1>
            <p className="text-muted-foreground text-sm mb-8 leading-relaxed max-w-2xl">
              {tx("Right away, or lock in a moment you're both free.")}
            </p>
            <div className="mb-6 grid gap-4 md:grid-cols-2 md:gap-5">
              {(
                [
                  {
                    id: "now" as const,
                    label: tx("Right now"),
                    desc: tx("They can join as soon as they open the link."),
                    icon: <ArrowRight className="w-5 h-5" />,
                  },
                  {
                    id: "later" as const,
                    label: tx("Schedule it"),
                    desc: tx("Pick a date and time. They'll see a countdown."),
                    icon: <Calendar className="w-5 h-5" />,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScheduledType(opt.id)}
                  aria-pressed={scheduledType === opt.id}
                  className="option min-h-[8.5rem] flex-col p-5 md:p-6"
                >
                  <span className="text-primary">{opt.icon}</span>
                  <div className="min-w-0">
                    <p className="lp-serif text-xl text-cream">{tx(opt.label)}</p>
                    <p className="text-[15px] text-muted-foreground mt-1.5 leading-relaxed">{tx(opt.desc)}</p>
                  </div>
                </button>
              ))}
            </div>
            {scheduledType === "later" && (
              <div className="editorial-card mb-6 grid gap-4 p-5 md:grid-cols-2 md:gap-5 md:p-6">
                <div>
                  <label
                    htmlFor="create-room-scheduled-date"
                    className="mb-3 block text-[13px] text-muted-foreground"
                  >
                    <Calendar className="me-2 inline h-3 w-3 align-middle opacity-70" aria-hidden />
                    {tx("Date")}
                  </label>
                  <div className="relative">
                    <input
                      ref={scheduledDateInputRef}
                      id="create-room-scheduled-date"
                      type="date"
                      value={scheduledDatePart}
                      onChange={(e) => setScheduledDatePart(e.target.value)}
                      aria-label={tx("Choose date for your date room")}
                      className={pickerInputClass}
                    />
                    <button
                      type="button"
                      onClick={() => openPickerInput(scheduledDateInputRef)}
                      className="absolute end-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45"
                      aria-label={tx("Open date picker")}
                    >
                      <Calendar className="h-5 w-5" aria-hidden />
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="create-room-scheduled-time"
                    className="mb-3 block text-[13px] text-muted-foreground"
                  >
                    <Clock className="me-2 inline h-3 w-3 align-middle opacity-70" aria-hidden />
                    {tx("Time")}
                  </label>
                  <div className="relative">
                    <input
                      ref={scheduledTimeInputRef}
                      id="create-room-scheduled-time"
                      type="time"
                      value={scheduledTimePart}
                      onChange={(e) => setScheduledTimePart(e.target.value)}
                      aria-label={tx("Choose time for your date room")}
                      className={pickerInputClass}
                    />
                    <button
                      type="button"
                      onClick={() => openPickerInput(scheduledTimeInputRef)}
                      className="absolute end-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45"
                      aria-label={tx("Open time picker")}
                    >
                      <Clock className="h-5 w-5" aria-hidden />
                    </button>
                  </div>
                </div>
              </div>
            )}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={next}
                disabled={scheduledType === "later" && !scheduleComplete}
                className="btn-primary w-full md:w-[calc((100%-1.25rem)/2)] flex items-center justify-center gap-2 py-4 font-medium"
              >
                {tx("Continue")}{" "} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === "experience" && (
          <div>
            <h1 className="lp-h2 text-3xl md:text-4xl leading-tight text-cream mb-3">
              {tx("Curate your date")}
            </h1>
            <p className="text-muted-foreground text-sm mb-6 leading-relaxed max-w-2xl">
              {tx("Choose what you can do together once you're in the room. These set what's on the menu; you don't have to open them all.")}
            </p>

            {isTryPackage(planMeta.package) && (
              <div className="mb-6 flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary/[0.07] px-4 py-3.5">
                <p className="text-sm leading-relaxed text-cream/85">
                  {txRich("<s>Try plan:</s> Watch and Music are included. Pick any {{TRY_GAME_LIMIT}} games to taste. You play each one's opening rounds free, and the whole night unlocks with a Date Pack, Long Pack, or Together.", { s: (c) => <span className="font-semibold text-cream">{c}</span>, TRY_GAME_LIMIT })}
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              {CURATABLE_ACTIVITIES.map((a) => {
                const available = availableActivityIds.has(a.id);
                const selected = available && curatedActivities.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleActivity(a.id)}
                    disabled={!available}
                    aria-pressed={selected}
                    className="option items-center gap-4 p-3 pe-4"
                  >
                    <img
                      src={ACTIVITY_TILES[a.id === "fridge" ? "bookshelf" : a.id]}
                      alt=""
                      loading="lazy"
                      className="h-20 w-20 shrink-0 rounded-xl object-cover"
                    />
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p className="lp-serif text-lg text-cream">
                        {tx(a.label)}
                      </p>
                      <p className="mt-1 text-sm leading-snug text-muted-foreground">{tx(a.tagline)}</p>
                    </div>
                    <span
                      className={cn(
                        "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition",
                        !available
                          ? "border-white/15 text-muted-foreground"
                          : selected
                            ? "border-primary bg-fill text-primary-foreground"
                            : "border-white/20 text-transparent",
                      )}
                      aria-hidden
                    >
                      {!available ? (
                        <Lock className="h-3 w-3" />
                      ) : selected ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-5 text-center text-[13px] text-muted-foreground">
              {tryPlan
                ? tx("{{filter}} of {{TRY_GAME_LIMIT}} games picked", { filter: curatedActivities.filter((id) => !(TRY_UTILITY_IDS as string[]).includes(id)).length, TRY_GAME_LIMIT })
                : tx("{{curatedActivities}} selected", { curatedActivities: curatedActivities.length })}
            </p>

            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={next}
                disabled={curatedActivities.length === 0}
                className="btn-primary w-full md:w-[calc((100%-1rem)/2)] flex items-center justify-center gap-2 py-4 font-medium"
              >
                {tx("Continue")}{" "} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === "greeting" && (
          <div className="space-y-8">
            <div className="flex flex-col-reverse gap-10 lg:grid lg:grid-cols-[1fr_minmax(280px,380px)] lg:items-start lg:gap-x-10 xl:grid-cols-[1fr_400px] xl:gap-x-12">
              <div className="flex min-h-0 min-w-0 flex-col">
                <h1 className="mb-3 font-serif font-medium text-3xl md:text-4xl leading-tight text-cream">
                  {txRich("Set the mood <s>(optional)</s>", { s: (c) => <span className="font-sans text-base font-normal text-muted-foreground md:text-lg">{c}</span> })}
                </h1>
                <p className="mb-6 max-w-lg text-sm leading-relaxed text-muted-foreground">
                  {tx("What your guest sees while they wait.")}
                </p>

                <div className="mb-6 space-y-3 md:mb-7">
                  <p className="text-[13px] text-muted-foreground">{tx("Lobby atmosphere")}</p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[...AMBIANCE_PRESETS, { id: PLAIN_MOOD, label: tx("Plain"), hint: tx("No background") }].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        // Click the selected mood again to clear it → plain room.
                        onClick={() =>
                          setLobbyAmbiance((cur) => (cur === p.id && p.id !== PLAIN_MOOD ? PLAIN_MOOD : p.id))
                        }
                        aria-pressed={lobbyAmbiance === p.id}
                        title={tx(p.hint)}
                        className="choice aspect-[4/3]"
                      >
                        {p.id !== PLAIN_MOOD && (
                          <img src={LOBBY_PREVIEW_SCENES[p.id].src.replace(/([?&]w=)\d+/, "$1480")} alt="" loading="lazy" />
                        )}
                        <span className="choice-text !p-2.5 text-sm text-cream">{tx(p.label)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="editorial-card mb-6 space-y-6 p-5 md:p-6 lg:mb-8">
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <label
                        className={cn(
                          "flex items-center gap-2 text-[13px] font-medium",
                          greetingFocus === "headline" ? "text-primary" : "text-cream/75",
                        )}
                        htmlFor="greeting-headline"
                      >
                        <Pen className="h-3 w-3 shrink-0 opacity-80" aria-hidden />
                        {tx("Headline")}
                      </label>
                      <span className="tabular-nums text-xs text-muted-foreground">{headline.length}/100</span>
                    </div>
                    <input
                      id="greeting-headline"
                      type="text"
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      onFocus={() => setGreetingFocus("headline")}
                      onBlur={(e) => scheduleGreetingBlurClear(e)}
                      placeholder={tx("e.g. I've been looking forward to this.")}
                      className={greetingInputClass}
                      maxLength={100}
                      autoComplete="off"
                    />
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <label
                        className={cn(
                          "text-[13px] font-medium",
                          greetingFocus === "subtext" ? "text-primary" : "text-cream/75",
                        )}
                        htmlFor="greeting-subtext"
                      >
                        {tx("Subtext")}
                      </label>
                      <span className="tabular-nums text-xs text-muted-foreground">{subtext.length}/280</span>
                    </div>
                    <textarea
                      id="greeting-subtext"
                      value={subtext}
                      onChange={(e) => setSubtext(e.target.value)}
                      onFocus={() => setGreetingFocus("subtext")}
                      onBlur={(e) => scheduleGreetingBlurClear(e)}
                      placeholder={tx("e.g. Pour yourself something nice. The door opens soon.")}
                      rows={4}
                      className={cn(greetingInputClass, "min-h-[6.25rem] resize-y")}
                      maxLength={280}
                    />
                  </div>
                </div>

                <div className="sticky bottom-0 z-30 mt-auto -mx-6 border-t border-white/[0.1] bg-background/95 px-6 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4 backdrop-blur-xl supports-[backdrop-filter]:bg-background/88 lg:static lg:z-auto lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:pb-0 lg:backdrop-blur-none supports-[backdrop-filter]:lg:bg-transparent">
                  <button
                    type="button"
                    onClick={handleCreate}
                    disabled={creating}
                    className="btn-primary flex w-full items-center justify-center gap-2 py-4 font-semibold"
                  >
                    {creating ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {" "}{tx("Creating your room…")}
                      </>
                    ) : (
                      <>
                        {ctaLabel()}
                      </>
                    )}
                  </button>
                </div>
              </div>

              <aside className="relative mx-auto w-full max-w-[380px] space-y-3 lg:mx-0 lg:max-w-none lg:sticky lg:top-28 xl:top-32">
                <p className="lp-serif text-lg text-cream">{tx("What your guest sees")}</p>
                <LobbyGreetingPreview
                  headline={headline}
                  subtext={subtext}
                  guestLabel={tx("your guest")}
                  scheduledPreview={lobbyScheduledPreviewLabel}
                  startsNow={scheduledType === "now"}
                  highlightField={greetingFocus}
                  ambiance={lobbyAmbiance}
                />
              </aside>
            </div>
          </div>
        )}
      </main>

      <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
        <DialogContent className="text-cream sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif font-medium text-xl">
              {paymentDialogTitle(selectedPlan)}
            </DialogTitle>
          </DialogHeader>
          {billingConfig ? (
            <PaymentCheckout
              config={billingConfig}
              product={productForPlan(selectedPlan)}
              label={paymentLabelForPlan(selectedPlan)}
              returnPaths={stripeReturnPaths(selectedPlan)}
              onConfigRefresh={refreshBilling}
              onComplete={handlePaymentComplete}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{tx("Loading checkout…")}</p>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
