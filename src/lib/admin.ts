/**
 * Admin portal API client — /v1/admin/*
 */
import { api } from "@/lib/api";

export type AdminStats = {
  total_users: number;
  new_users_7d: number;
  active_subscriptions: number;
  total_pass_credits: number;
  live_rooms: number;
  persistent_rooms: number;
  promo_redemptions_30d: number;
  mpesa_success_30d: number;
};

export type AdminUserRow = {
  id: string;
  email: string;
  display_name: string;
  country: string | null;
  /** Where Growth places them (signup region, else last visit, else profile). Null = unknown. */
  location?: string | null;
  /** Team / test account: left out of Growth. */
  is_team?: boolean;
  provider: string | null;
  is_admin: boolean;
  account_tier: string;
  account_tier_label: string;
  created_at: string;
  last_login_at: string | null;
};

export type AdminUserDetail = AdminUserRow & {
  date_pack_remaining: number;
  long_pack_remaining: number;
  together_remaining: number;
  crew_remaining: number;
  has_active_subscription: boolean;
  referral_code: string;
  stripe_customer_id: string | null;
};

export type PromoCode = {
  id: string;
  code: string;
  label: string;
  description: string | null;
  kind: "tier_grant" | "percent_off" | "fixed_off";
  tier_product: "date_pack" | "long_pack" | "together" | "crew" | null;
  percent_off: number | null;
  fixed_off_cents: number | null;
  subscription_days: number | null;
  pass_units: number | null;
  max_redemptions: number | null;
  redemption_count: number;
  max_per_user: number;
  valid_from: string | null;
  valid_until: string | null;
  is_active: boolean;
  created_at: string;
};

export type AdminRoomRow = {
  id: string;
  code: string;
  state: string;
  package: string;
  persistence: string;
  host_email: string | null;
  participant_count: number;
  max_participants: number;
  created_at: string;
  expires_at: string | null;
};

export type AdminAuditRow = {
  id: string;
  admin_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
};

export type Page<T> = { items: T[]; next_cursor: string | null };

export function getAdminMe() {
  return api.get<{ id: string; email: string; display_name: string; is_admin: boolean }>(
    "/v1/admin/me",
  );
}

export function getAdminStats() {
  return api.get<AdminStats>("/v1/admin/stats");
}

export function listAdminUsers(params?: { search?: string; cursor?: string; limit?: number }) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.cursor) qs.set("cursor", params.cursor);
  if (params?.limit) qs.set("limit", String(params.limit));
  const q = qs.toString();
  return api.get<Page<AdminUserRow> & { total?: number | null }>(`/v1/admin/users${q ? `?${q}` : ""}`);
}

export function getAdminUser(id: string) {
  return api.get<AdminUserDetail>(`/v1/admin/users/${id}`);
}

export function grantUserProduct(
  id: string,
  body: { product: string; subscription_days?: number; note?: string },
) {
  return api.post<void>(`/v1/admin/users/${id}/grant`, body);
}

export function revokeUserSubscription(id: string) {
  return api.post<void>(`/v1/admin/users/${id}/revoke-subscription`);
}

export function setUserAdmin(id: string, is_admin: boolean) {
  return api.patch<void>(`/v1/admin/users/${id}/admin`, { is_admin });
}

/** Team / test accounts are left out of Growth. Friends we invite are not team. */
export function setUserTeam(id: string, is_team: boolean) {
  return api.patch<{ ok: boolean; is_team: boolean }>(`/v1/admin/users/${id}/team`, { is_team });
}

export function listPromoCodes() {
  return api.get<Page<PromoCode>>("/v1/admin/promo-codes");
}

export function createPromoCode(body: Record<string, unknown>) {
  return api.post<PromoCode>("/v1/admin/promo-codes", body);
}

export function generatePromoCodes(body: Record<string, unknown>) {
  return api.post<{ items: PromoCode[] }>("/v1/admin/promo-codes/generate", body);
}

export function updatePromoCode(id: string, body: Record<string, unknown>) {
  return api.patch<PromoCode>(`/v1/admin/promo-codes/${id}`, body);
}


// --- Chaperon (AI observer) provider config -------------------------------

export type ChaperonProviderInfo = {
  id: string; // mock | anthropic | gemini | openai | openai_compat
  configured: boolean; // env keys present (never the key itself)
  default_model: string;
  models: string[]; // suggested models for the dropdown
};

export type ChaperonTestResult = {
  ok: boolean;
  error: string | null;
  latency_ms: number | null;
  signals: number;
  sample_whisper: string | null;
};

export type ChaperonThinking = "off" | "low" | "medium";

export function testChaperonProvider(body: {
  provider: string;
  model: string;
  thinking?: ChaperonThinking;
}) {
  return api.post<ChaperonTestResult>("/v1/admin/chaperon/test", body);
}

export type ChaperonStats = {
  sessions_today: number;
  signals_today: number;
  thumbs_up_pct: number | null;
};

export type ChaperonConfig = {
  provider: string;
  model: string;
  // How much a Claude 5.x judge may think before answering.
  thinking?: ChaperonThinking;
  thinking_levels?: ChaperonThinking[];
  providers: ChaperonProviderInfo[];
  stats: ChaperonStats;
};

export function getChaperonConfig() {
  return api.get<ChaperonConfig>("/v1/admin/chaperon/config");
}

export function setChaperonConfig(body: {
  provider: string;
  model: string;
  thinking?: ChaperonThinking;
}) {
  return api.patch<ChaperonConfig>("/v1/admin/chaperon/config", body);
}

// --- Coach beta (gated premium) — applicant queue + grant -----------------

export type CoachBetaApplication = {
  id: string;
  user_id: string;
  email: string;
  display_name: string;
  reason: string;
  status: string;
  created_at: string;
  calls_remaining: number;
  decided_at?: string | null;
  decline_reason?: string | null;
  is_team?: boolean;
};

export type CoachBetaApplicationsResponse = {
  items: CoachBetaApplication[];
  pending_count: number;
};

export function listCoachBetaApplications() {
  return api.get<CoachBetaApplicationsResponse>("/v1/admin/chaperon/coach-beta/applications");
}

export type CoachBetaGrantResult = {
  user_id: string;
  calls_remaining: number;
  calls_granted_total: number;
};

// The server clamps calls to 1..5; the UI stepper enforces the same range.
export const COACH_BETA_MAX_GRANT = 5;

export function grantCoachBeta(body: { user_id: string; calls: number }) {
  return api.post<CoachBetaGrantResult>("/v1/admin/chaperon/coach-beta/grant", body);
}

// --- Chaperon Protect entitlement (free first date, then metered) ------------

export type ProtectGrantResult = {
  user_id: string;
  credits_remaining: number;
  credits_granted_total: number;
};

// Server clamps to 1..10; the stepper enforces the same.
export const PROTECT_MAX_GRANT = 10;

export function getProtectConfig() {
  return api.get<{ metering_enabled: boolean }>("/v1/admin/chaperon/protect-config");
}

// --- STT stream-cost summary (the agent's spend) ---

export type StreamCostVendor = {
  vendor: string;
  sessions: number;
  stream_hours: number;
  est_cost_usd: number;
};

export type StreamCostSummary = {
  window_days: number;
  vendors: StreamCostVendor[];
  total_sessions: number;
  total_stream_hours: number;
  total_est_cost_usd: number;
};

export function getStreamCosts(windowDays = 30) {
  return api.get<StreamCostSummary>(
    `/v1/admin/chaperon/stream-costs?window_days=${windowDays}`,
  );
}

export function setProtectMetering(enabled: boolean) {
  return api.patch<{ metering_enabled: boolean }>("/v1/admin/chaperon/protect-config", {
    enabled,
  });
}

export function grantProtect(body: { user_id: string; dates: number }) {
  return api.post<ProtectGrantResult>("/v1/admin/chaperon/protect/grant", body);
}

// --- Chaperon speech-to-text (STT) provider ---------------------------------

export type SttProviderInfo = {
  id: string; // mock | deepgram | assemblyai
  configured: boolean; // env key present (never the key itself)
};

export type SttConfig = {
  provider: string;
  providers: SttProviderInfo[];
};

export type SttTestResult = {
  ok: boolean;
  error: string | null;
  latency_ms: number | null;
  sample_transcript: string | null;
};

export function getSttConfig() {
  return api.get<SttConfig>("/v1/admin/chaperon/stt-config");
}

export function setSttConfig(body: { provider: string }) {
  return api.patch<SttConfig>("/v1/admin/chaperon/stt-config", body);
}

export function testSttProvider(body: { provider: string }) {
  return api.post<SttTestResult>("/v1/admin/chaperon/stt-test", body);
}

export function getPlatformInfo() {
  return api.get<{ environment: string; paywall_enabled: boolean; admin_emails_configured: number }>(
    "/v1/admin/platform",
  );
}

export function redeemPromoCode(code: string) {
  return api.post<{ success: boolean; message: string; benefit: string }>(
    "/v1/billing/redeem-promo",
    { code },
  );
}

// --- Beta console (structure only: pseudonyms, pattern codes, no words) -----

export type BetaReview = { verdict: string; tag: string | null; note: string; at: string };

export type BetaSignalRow = {
  event_id: string;
  at: string;
  call: string;
  tester: string;
  team: boolean;
  mode: string;
  family: "protect" | "coach";
  check_id: string;
  severity: string;
  confidence: number;
  pattern: string;
  provider: string;
  model: string;
  rubric_version: string;
  elapsed_sec: number;
  outcome: string;
  reaction: string | null;
  reaction_reason: string | null;
  shared: boolean;
  probe: boolean;
  review: BetaReview | null;
};

export type BetaFeedFilters = {
  family?: "protect" | "coach";
  outcome?: "shown" | "suppressed" | "pending";
  reacted?: boolean;
  reviewed?: boolean;
  probe?: boolean;
  shared?: boolean;
  mine?: boolean;
  team?: boolean;
  call?: string;
};

function qs(params: Record<string, string | number | boolean | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function getBetaFeed(filters: BetaFeedFilters, cursor?: string, limit = 50) {
  return api.get<{ items: BetaSignalRow[]; next_cursor: string | null }>(
    `/v1/admin/beta/feed${qs({ ...filters, cursor, limit })}`,
  );
}

export type BetaOverview = {
  on_air: { sessions: number; coached: number; guardian: number };
  today: Record<string, number | null>;
  yesterday: Record<string, number | null>;
  unreviewed: number;
};

export function getBetaOverview() {
  return api.get<BetaOverview>("/v1/admin/beta/overview");
}

export type BetaLiveSession = {
  session_id: string;
  call: string;
  tester: string;
  team: boolean;
  mode: string;
  started_at: string;
  signals: number;
  shown: number;
  probe_armed: boolean;
  newest: { check_id: string; confidence: number; at: string; outcome: string } | null;
};

export function getBetaLive() {
  return api.get<{ sessions: BetaLiveSession[] }>("/v1/admin/beta/live");
}

export function getBetaReviewQueue(limit = 10) {
  return api.get<{ items: BetaSignalRow[]; unreviewed: number }>(
    `/v1/admin/beta/review/queue${qs({ limit })}`,
  );
}

export type BetaVerdict = "correct" | "wrong" | "borderline";
export type BetaVerdictTag = "user_right" | "missed_worse" | "wording_off" | "rubric_gap";

export function postBetaVerdict(body: {
  event_id: string;
  verdict: BetaVerdict;
  tag?: BetaVerdictTag;
  note?: string;
}) {
  return api.post<void>("/v1/admin/beta/review/verdicts", body);
}

export type BetaNeedsYou = {
  id: string;
  severity: "alert" | "warn";
  title: string;
  detail: string;
  action: "end_sessions" | null;
  rooms: string[];
};

export type BetaHealth = {
  builds: { api: string; worker: string };
  needs_you: BetaNeedsYou[];
  stuck_sessions: { room_id: string; call: string; started_at: string; hours: number }[];
  cost: { rows_today: number; sessions_ended_today: number };
  unwritten_debriefs: number;
  suppression: { signals: number; agent: number; gate: number };
  judges: {
    provider: string;
    model: string;
    signals: number;
    shown: number;
    probes: number;
    agree_rate_pct: number | null;
    evals: number;
    errors: number;
    error_rate_pct: number | null;
    mean_latency_ms: number | null;
    slow: number;
  }[];
  by_check: { check_id: string; signals: number; shown: number; agree_rate_pct: number | null }[];
};

export function getBetaHealth() {
  return api.get<BetaHealth>("/v1/admin/beta/health");
}

export function postBetaEndSessions(room_ids: string[]) {
  return api.post<{ ended: number }>("/v1/admin/beta/health/end-sessions", { room_ids });
}

export type CoachBetaDeclineReason = "no_reason" | "duplicate_device" | "not_yet" | "other";

export function declineCoachBeta(body: { user_id: string; reason: CoachBetaDeclineReason }) {
  return api.post<{ status: string; reason: string }>("/v1/admin/chaperon/coach-beta/decline", body);
}

// --- Squad beta (friend nights) - request queue + grant/decline -----------

export type SquadBetaApplication = {
  id: string;
  user_id: string;
  email: string;
  display_name: string;
  is_team: boolean;
  city: string;
  country: string | null;
  group_size: number;
  plans: string[];
  note: string;
  status: "pending" | "granted" | "declined";
  created_at: string;
  decided_at: string | null;
  decline_reason: string | null;
};

export type SquadBetaApplicationsResponse = {
  items: SquadBetaApplication[];
  counts: {
    pending: number;
    granted: number;
    declined: number;
    with_access: number;
    pending_by_country: Record<string, number>;
  };
};

export type SquadBetaDeclineReason = "not_yet" | "full" | "other";

export function listSquadBetaApplications(status: "pending" | "granted" | "declined" | "all") {
  return api.get<SquadBetaApplicationsResponse>(`/v1/admin/squad/beta/applications${qs({ status })}`);
}

export type SquadBetaGrantResult = {
  status: string;
  gift_nights: number;
  /** Where the gift landed; null while it waits for their first squad room. */
  gift_room_id: string | null;
};

/** Let someone into the Squad beta, optionally with nights as a gift. */
export function grantSquadBeta(body: { user_id: string; gift_nights?: number }) {
  return api.post<SquadBetaGrantResult>("/v1/admin/squad/beta/grant", body);
}

export type AdminSquadRoom = {
  id: string;
  code: string;
  name: string | null;
  owner_id: string;
  owner_email: string;
  owner_name: string;
  seats: number;
  nights_left: number;
  seat_nights: number;
  members: number;
  nights_played: number;
  night_on: boolean;
  created_at: string;
};

export function listAdminSquadRooms(q?: string) {
  return api.get<{ items: AdminSquadRoom[] }>(`/v1/admin/squad/rooms${qs({ q: q?.trim() || undefined })}`);
}

export type AdminSquadCard = {
  id: string;
  game: string;
  deck: "mild" | "spicy";
  region: string;
  text: string;
  dealt: number;
  skipped: number;
};

/** Every card dealt so far, most skipped first: the beta's cut list. */
export function listAdminSquadCards() {
  return api.get<{ items: AdminSquadCard[] }>("/v1/admin/squad/cards");
}

/** Free nights for a squad room, sized to its seats. Never expire. */
export function giftSquadNights(roomId: string, body: { nights: number; note?: string }) {
  return api.post<AdminSquadRoom>(`/v1/admin/squad/rooms/${roomId}/nights`, body);
}

export type SquadLaunchMode = "beta" | "live";

export function getSquadLaunchMode() {
  return api.get<{ mode: SquadLaunchMode }>("/v1/admin/squad/mode");
}

export function setSquadLaunchMode(mode: SquadLaunchMode) {
  return api.post<{ mode: SquadLaunchMode }>("/v1/admin/squad/mode", { mode });
}

export function declineSquadBeta(body: { user_id: string; reason: SquadBetaDeclineReason }) {
  return api.post<{ status: string }>("/v1/admin/squad/beta/decline", body);
}

export function listCoachBetaApplicationsBy(status: "pending" | "granted" | "declined" | "all") {
  return api.get<CoachBetaApplicationsResponse>(
    `/v1/admin/chaperon/coach-beta/applications${qs({ status })}`,
  );
}

// --- Admin ramp: dashboard, search, feedback ------------------------------

export type AdminStatsDeltas = {
  days: number;
  current: Record<string, number | null>;
  prior: Record<string, number | null>;
  now: { total_users: number; live_rooms: number; live_dates: number; live_persistent: number; active_subscriptions: number };
  signups_by_source: Record<string, number>;
};
export function getAdminStatsDeltas(days = 30) {
  return api.get<AdminStatsDeltas>(`/v1/admin/stats/deltas${qs({ days })}`);
}

export type AdminNeedsActionRow = {
  id: string;
  severity: "alert" | "warn";
  title: string;
  detail: string;
  action: "end_sessions" | null;
  href: string | null;
  rooms: string[];
};
export function getAdminNeedsAction() {
  return api.get<{ items: AdminNeedsActionRow[] }>("/v1/admin/needs-action");
}

export type AdminTimeseries = { days: number; points: { day: string; revenue_kes: number; rooms_opened: number }[] };
export function getAdminTimeseries(days = 30) {
  return api.get<AdminTimeseries>(`/v1/admin/timeseries${qs({ days })}`);
}

export type AdminSearchResult = {
  users: { id: string; email: string; display_name: string }[];
  rooms: { id: string; code: string; state: string }[];
  promo_codes: { id: string; code: string; label: string }[];
};
export function adminSearch(q: string) {
  return api.get<AdminSearchResult>(`/v1/admin/search${qs({ q })}`);
}

export type AdminFeedbackRow = {
  id: string;
  created_at: string;
  user_id: string | null;
  display_name: string;
  email: string;
  team: boolean;
  surface: string;
  activity_id: string | null;
  kind: "confusing" | "broken" | "idea" | "loved";
  text: string;
  platform: string;
  app_version: string | null;
  status: "new" | "seen" | "done";
  admin_note: string;
  updated_at: string;
};
export function listAdminFeedback(params: { status?: string; kind?: string; cursor?: string; limit?: number }) {
  return api.get<{ items: AdminFeedbackRow[]; next_cursor: string | null; total: number; counts: Record<string, number> }>(
    `/v1/admin/feedback${qs(params)}`,
  );
}
export function updateAdminFeedback(id: string, body: { status?: "new" | "seen" | "done"; admin_note?: string }) {
  return api.patch<AdminFeedbackRow>(`/v1/admin/feedback/${id}`, body);
}

export function listAdminRooms(params: { state?: string; persistence?: string; cursor?: string; limit?: number }) {
  return api.get<Page<AdminRoomRow> & { total?: number | null }>(`/v1/admin/rooms${qs(params)}`);
}
export function listAdminAudit(params: { action?: string; cursor?: string; limit?: number }) {
  return api.get<Page<AdminAuditRow> & { total?: number | null }>(`/v1/admin/audit${qs(params)}`);
}
export function listAdminPromoCodes(params: { label?: string; cursor?: string; limit?: number }) {
  return api.get<Page<PromoCode> & { total?: number | null }>(`/v1/admin/promo-codes${qs(params)}`);
}

/* ── Growth analytics (/v1/admin/analytics) ─────────────────────────────── */

export type AnalyticsFunnelStep = {
  /** came_back_later and paid come only from servers older than the funnel rework. */
  step: "signed_up" | "opened_or_joined_room" | "had_a_date" | "used_again" | "came_back_later" | "paid";
  users: number;
};

/** Counts beside the funnel: where people drop off, and who paid. */
export type AnalyticsUsage = {
  never_opened_a_room: number;
  opened_but_no_date: number;
  used_again_any: number;
  used_again_without_a_date: number;
  paid: number;
};

export type AnalyticsDay = {
  day: string;
  opened: number;
  opened_paid: number;
  opened_free: number;
  dates: number;
  ended: number;
  closed: number;
  promoted: number;
  active_users: number;
  signups: number;
};

export type AnalyticsCountryRow = {
  /** ISO alpha-2, or "unknown". */
  country: string;
  signed_up: number;
  new_in_period: number;
  /** Missing on servers older than the funnel rework. */
  opened_a_room?: number;
  had_a_date: number;
  /** Opened or joined a room a day or more after signing up. */
  used_again?: number;
  /** Older servers: any visit on a later day. Mirrors used_again on newer ones. */
  came_back_later: number;
  paid: number;
};

export type AnalyticsPurchaseGroup = {
  product: string;
  /** apple | google | stripe | mpesa | pokeapay | promo | admin | dev */
  provider: string;
  /** real | promo | admin | dev | test */
  source: string;
  store_country: string | null;
  currency: string | null;
  count: number;
  buyers: number;
  amount: number | null;
};

export type MarketRevenue = {
  market: "KE" | "MA" | "other";
  /** The currency this market is shown in; `amount` is in it. */
  currency: string;
  amount: number;
  sales: number;
  buyers: number;
  /** Sales whose store reports no price (Google Play). Counted in `sales`. */
  no_amount: number;
  /** The exact amounts behind the total; `converted` is null without a rate. */
  paid: { currency: string; amount: number; converted: number | null }[];
};
export type RevenueRates = { as_of: string; source: string; per_usd: Record<string, number> };

export type AnalyticsReport = {
  days: number;
  include_team: boolean;
  country?: string | null;
  /** Missing on servers older than backend#73. */
  countries?: AnalyticsCountryRow[];
  /** Missing on servers older than backend#77. */
  platform?: string | null;
  channel?: string | null;
  /** date | squad filter echoed back, and rooms opened by kind (always all). */
  kind?: RoomKindFilter | null;
  room_kinds?: Partial<Record<RoomKindFilter, number>>;
  channels?: (Omit<AnalyticsCountryRow, "country"> & { channel: string })[];
  platforms?: (Omit<AnalyticsCountryRow, "country"> & { platform: string })[];
  room_types?: {
    package: string;
    opened: number;
    scheduled: number;
    dates: number;
    guest_partner: number;
    median_call_seconds: number | null;
  }[];
  revenue?: { product: string; currency: string | null; sales: number; buyers: number; amount: number | null }[];
  /** Real money by where the payer is. Missing on servers older than backend#139. */
  revenue_by_market?: MarketRevenue[];
  revenue_rates?: RevenueRates;
  /** Real money from team and test accounts, left out of `revenue` (empty
   *  with include_team on). Missing on servers older than backend#112. */
  team_revenue?: { product: string; currency: string | null; sales: number; buyers: number; amount: number | null }[];
  /** Every real-money payment in the window, whoever paid and whatever the
   *  filters: the number that matches the statements. */
  received_total?: { currency: string | null; sales: number; amount: number | null }[];
  tracking_since: string | null;
  funnel: AnalyticsFunnelStep[];
  usage?: AnalyticsUsage;
  cohorts: { week_of: string; signed_up: number; active_pct: (number | null)[] }[];
  daily: AnalyticsDay[];
  rooms_by_package: { package: string; paid_via: string; rooms: number }[];
  promotions: Record<string, number>;
  renewals: Record<string, number>;
  closed_reasons: Record<string, number>;
  median_call_seconds: number | null;
  open_ended_unpaid_rooms: {
    room_id: string;
    code: string;
    created_at: string;
    state: string;
    host_email: string | null;
    team: boolean;
  }[];
  /** Missing on servers older than the purchase log (backend#76). */
  purchases?: AnalyticsPurchaseGroup[];
  recent: {
    kind: string;
    at: string;
    user_email: string | null;
    room_id: string | null;
    props: Record<string, unknown>;
    backfilled: boolean;
  }[];
};

export type AnalyticsBackfillResult = {
  applied: boolean;
  events: number;
  events_by_kind: Record<string, number>;
  active_user_days: number;
  users_with_activity: number;
};

export type AnalyticsFilters = {
  country?: string | null;
  platform?: string | null;
  channel?: string | null;
  /** date | squad: only rooms of that kind (untagged history = date). */
  kind?: RoomKindFilter | null;
};

export type RoomKindFilter = "date" | "squad";

export const ROOM_KIND_LABELS: Record<RoomKindFilter, string> = { date: "Dates", squad: "Squad nights" };

export async function getAdminAnalytics(days: number, includeTeam = false, filters: AnalyticsFilters = {}) {
  const q = new URLSearchParams({ days: String(days), include_team: String(includeTeam) });
  for (const [k, v] of Object.entries(filters)) if (v) q.set(k, v);
  return api.get<AnalyticsReport>(`/v1/admin/analytics?${q.toString()}`);
}

export type ActivityGroup = "calls" | "rooms" | "signups";

export type ActivityItem = {
  kind: string;
  at: string;
  user_email: string | null;
  room_id: string | null;
  props: Record<string, unknown>;
  backfilled: boolean;
};

export type ActivityPage = { items: ActivityItem[]; next_before: string | null; total: number };

export async function getAdminActivity(opts: {
  includeTeam?: boolean;
  group?: ActivityGroup | null;
  search?: string;
  before?: string | null;
  limit?: number;
}) {
  const q = new URLSearchParams({ include_team: String(Boolean(opts.includeTeam)), limit: String(opts.limit ?? 50) });
  if (opts.group) q.set("group", opts.group);
  if (opts.search?.trim()) q.set("search", opts.search.trim());
  if (opts.before) q.set("before", opts.before);
  return api.get<ActivityPage>(`/v1/admin/analytics/activity?${q.toString()}`);
}

export async function postAdminAnalyticsBackfill(apply: boolean) {
  return api.post<AnalyticsBackfillResult>(`/v1/admin/analytics/backfill?apply=${apply}`, {});
}

/* ── World map (/v1/admin/world) ────────────────────────────────────────── */

export type AdminWorldCounts = {
  people: number;
  /** Any signed-in visit since midnight UTC. */
  active_today: number;
  on_call_now: number;
  had_a_date: number;
  paid: number;
};

export type AdminWorld = {
  generated_at: string;
  countries: ({ country: string } & AdminWorldCounts)[];
  unknown: AdminWorldCounts;
  guests_on_call_now: number;
};

/** People per country. Missing (404) on servers older than the world map. */
export async function getAdminWorld(includeTeam = false) {
  return api.get<AdminWorld>(`/v1/admin/world?include_team=${includeTeam}`);
}

/* ── Feature usage (/v1/admin/features) ─────────────────────────────────── */

export type FeatureRow = {
  feature: string;
  rooms_used: number;
  rooms_opened_only: number;
  abandon_rate: number | null;
  share_of_dates: number | null;
  median_minutes: number | null;
  users: number;
  repeat_users: number;
  in_paid_rooms: number | null;
  by_package: Record<string, number>;
};

export type FeaturesReport = { days: number; rooms: number; dated_rooms: number; features: FeatureRow[] };

export async function getAdminFeatures(days: number, includeTeam = false, filters: AnalyticsFilters = {}) {
  const q = new URLSearchParams({ days: String(days), include_team: String(includeTeam) });
  for (const [k, v] of Object.entries(filters)) if (v) q.set(k, v);
  return api.get<FeaturesReport>(`/v1/admin/features?${q.toString()}`);
}

/* ── Payments (/v1/admin/payments) ──────────────────────────────────────── */

export type StuckPayment = {
  id: string;
  user_id: string;
  room_id: string | null;
  product_kind: string;
  amount: number;
  currency: string;
  status: string;
  result_description: string | null;
  order_reference: string | null;
  mpesa_receipt: string | null;
  phone_hint: string;
  created_at: string;
};

export type UnmatchedCredit = {
  receipt: string;
  amount: number;
  at: string;
  description: string;
  phone_hint: string;
  candidates: { id: string; product_kind: string; status: string; phone_hint: string; created_at: string }[];
};

export async function listStuckPayments() {
  return api.get<{ rows: StuckPayment[] }>("/v1/admin/payments/attention");
}

export async function listUnmatchedPayments(days: number) {
  return api.get<{ days: number; credits: UnmatchedCredit[] }>(`/v1/admin/payments/unmatched?days=${days}`);
}

export async function recheckPayment(id: string) {
  return api.post<{ outcome: string; status: string }>(`/v1/admin/payments/${id}/recheck`, {});
}

export async function creditPayment(id: string, receipt: string) {
  return api.post<{ outcome: string; status: string }>(`/v1/admin/payments/${id}/credit`, { receipt });
}

export type RecentPayment = {
  id: string;
  at: string;
  user_id: string;
  customer: string;
  product: string;
  amount: number;
  currency: string;
  status: "completed" | "pending" | "unconfirmed" | "failed" | string;
  result_description: string | null;
  mpesa_receipt: string | null;
  room_name: string | null;
  phone_hint: string;
};

export type RecentPayments = {
  days: number;
  received: { currency: string; amount: number }[];
  completed: number;
  confirming: number;
  failed: number;
  rows: RecentPayment[];
};

export async function listRecentPayments(days: number) {
  return api.get<RecentPayments>(`/v1/admin/payments/recent?days=${days}`);
}
