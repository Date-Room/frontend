/**
 * Who changed what, as sentences grouped by day. The raw action and its
 * target stay one hover away, for anyone matching it to the server.
 */
import { useState } from "react";
import { listAdminAudit, type AdminAuditRow } from "@/lib/admin";
import { useCursorPages } from "@/hooks/useCursorPages";
import { Pager } from "@/components/admin/Pager";
import { AdminFilterTabs } from "@/components/admin/AdminTabs";
import { PageHeader } from "@/components/admin/AdminUI";
import { SkeletonList } from "@/components/skeletons/AppSkeletons";
import { cn } from "@/lib/utils";

/** Pure: how serious an admin action is, for the severity mark and filter. */
export function auditSeverity(action: string): "info" | "warn" | "danger" {
  if (/revoke|delete|force_close|make_admin|set_admin|end_sessions/.test(action)) return "danger";
  if (/grant|decline|set_team|billing_region|promo_created|feedback_update/.test(action)) return "warn";
  return "info";
}

const PRODUCTS: Record<string, string> = {
  date_pack: "a Date Pack",
  long_pack: "a Long Pack",
  together: "Together +1",
  crew: "Crew",
  single_pass: "a single pass",
};

const words = (s: string) => s.replace(/_/g, " ");
const count = (n: unknown, one: string, many = `${one}s`) => `${Number(n) || 0} ${Number(n) === 1 ? one : many}`;

/** Pure: an admin action as a sentence. An action this console doesn't know
 *  yet still reads as words, never as a blank. */
export function auditSentence({ action, payload, target_id }: Pick<AdminAuditRow, "action" | "payload" | "target_id">): string {
  const p = payload ?? {};
  const text = (k: string) => (typeof p[k] === "string" && p[k] ? words(p[k] as string) : "");
  switch (action) {
    case "set_squad_mode":
      return `Set Squad to ${text("mode") || target_id || "a new mode"}`;
    case "set_chaperon_provider":
      return `Set the Chaperon AI to ${[p.provider, p.model].filter(Boolean).join(", ") || "a new provider"}`;
    case "set_stt_provider":
      return `Set speech-to-text to ${p.provider ?? "a new provider"}`;
    case "set_protect_metering":
      return p.enabled ? "Turned Protect metering on" : "Turned Protect metering off";
    case "grant_protect":
      return `Gave someone ${count(p.dates, "Protect date")}`;
    case "grant_coach_beta":
      return `Gave someone ${count(p.calls, "Coach call")}`;
    case "decline_coach_beta":
      return `Declined a Coach beta request${text("reason") ? ` (${text("reason")})` : ""}`;
    case "grant_squad_beta":
      return `Let someone into Squad${Number(p.gift_nights) > 0 ? ` with ${count(p.gift_nights, "night")}` : ""}`;
    case "decline_squad_beta":
      return `Declined a Squad request${text("reason") ? ` (${text("reason")})` : ""}`;
    case "gift_squad_nights":
      return `Added ${count(p.nights, "free night")} to a squad room`;
    case "grant_product":
      return `Gave someone ${PRODUCTS[String(p.product)] ?? (text("product") || "a plan")}`;
    case "revoke_subscription":
      return p.count === 0 ? "Tried to revoke a subscription, but none was active" : "Revoked a subscription";
    case "set_team":
      return p.is_team ? "Marked an account as team or test" : "Counted an account as a real user again";
    case "set_admin":
      return p.is_admin ? "Made someone an admin" : "Removed someone's admin rights";
    case "set_billing_region":
      return `Changed a payment region from ${p.from ?? "none"} to ${p.to ?? "none"}`;
    case "create_promo":
      return `Created the promo code ${p.code ?? ""}`.trim();
    case "bulk_create_promo":
      return `Created ${count(p.count, "promo code")}`;
    case "update_promo":
      return p.is_active === true ? "Turned a promo code on" : p.is_active === false ? "Paused a promo code" : "Changed a promo code";
    case "analytics_backfill":
      return "Rebuilt the Growth history";
    case "feedback_update":
      return `Marked feedback as ${text("status") || "updated"}`;
    case "beta_verdict":
      return `Reviewed a Chaperon signal${text("verdict") ? `: ${text("verdict")}` : ""}`;
    case "beta_end_sessions":
      return `Closed ${count(p.ended, "stuck session")}`;
    case "payment_recheck":
      return `Re-checked a payment${text("outcome") ? `: ${text("outcome")}` : ""}`;
    case "payment_credit":
      return `Credited a payment${p.receipt ? ` against receipt ${p.receipt}` : ""}`;
    default: {
      const s = words(action);
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
  }
}

/** Pure: "Today", "Yesterday" or the date, by the reader's own clock. */
export function auditDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return d.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}

const MARK = {
  info: { dot: "bg-muted-foreground", label: "Routine" },
  warn: { dot: "bg-warn", label: "Gives or changes access" },
  danger: { dot: "bg-bad", label: "Takes something away, or changes admins" },
};

export default function AdminAudit() {
  const [severity, setSeverity] = useState<"all" | "info" | "warn" | "danger">("all");
  const pages = useCursorPages<AdminAuditRow>({
    queryKey: ["admin-audit"],
    fetchPage: (cursor, limit) => listAdminAudit({ cursor, limit }),
    perPage: 50,
  });
  const rows = severity === "all" ? pages.items : pages.items.filter((r) => auditSeverity(r.action) === severity);
  const days: { day: string; rows: AdminAuditRow[] }[] = [];
  for (const row of rows) {
    const day = auditDay(row.created_at);
    if (days[days.length - 1]?.day === day) days[days.length - 1].rows.push(row);
    else days.push({ day, rows: [row] });
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log">Who changed what: access, promo codes, admin rights and settings.</PageHeader>

      <AdminFilterTabs
        aria-label="Filter by severity"
        value={severity}
        onChange={setSeverity}
        options={[
          { value: "all", label: "All on this page" },
          { value: "info", label: "Routine" },
          { value: "warn", label: "Access changes" },
          { value: "danger", label: "Serious" },
        ]}
      />

      <div className="admin-panel overflow-hidden">
        {pages.isLoading && <SkeletonList rows={8} className="border-0" />}
        {!pages.isLoading && rows.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nothing like that on this page.</p>
        )}
        {days.map(({ day, rows: list }) => (
          <section key={day} aria-label={day}>
            <h2 className="border-b border-border bg-secondary px-4 py-2 text-xs font-semibold text-cream">{day}</h2>
            <ul>
              {list.map((row) => {
                const mark = MARK[auditSeverity(row.action)];
                const target = [row.target_type, row.target_id].filter(Boolean).join(": ");
                return (
                  <li key={row.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 border-b border-border px-4 py-3 text-sm sm:grid-cols-[auto_3.5rem_minmax(0,1fr)_auto]">
                    <span role="img" aria-label={mark.label} title={mark.label} className={cn("h-2 w-2 self-center rounded-full", mark.dot)} />
                    <time dateTime={row.created_at} title={new Date(row.created_at).toLocaleString()} className="hidden text-xs tabular-nums text-muted-foreground sm:block">
                      {new Date(row.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                    </time>
                    <span title={target ? `${row.action} · ${target}` : row.action} className="min-w-0 break-words text-cream">
                      {auditSentence(row)}
                      {row.target_type && row.target_type !== "app_setting" && row.target_type !== "squad" && row.target_id && (
                        <span className="ml-2 font-mono text-xs text-muted-foreground">{row.target_id.slice(0, 8)}</span>
                      )}
                    </span>
                    <span className="col-start-2 truncate text-xs text-muted-foreground sm:col-start-auto">
                      <span className="sm:hidden">{new Date(row.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · </span>
                      {row.admin_email ?? "deleted admin"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <Pager from={pages.from} to={pages.to} total={pages.total} perPage={pages.perPage} onPerPage={pages.setPerPage} hasPrev={pages.hasPrev} hasNext={pages.hasNext} onPrev={pages.prev} onNext={pages.next} noun="entries" busy={pages.isFetching} />
      </div>
    </div>
  );
}
