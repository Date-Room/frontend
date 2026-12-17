import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  Pencil,
  ChevronRight,
  Loader2,
  Search,
  X,
  Check,
  Gift,
  Copy,
  Share2,
} from "lucide-react";
import { authClient } from "@/lib/authClient";
import { useQuery } from "@tanstack/react-query";
import { getMe, getReferrals, updateMe, type UserMe } from "@/lib/users";
import { getEntitlement, paymentRailLabel } from "@/lib/billing";
import { redeemPromoCode } from "@/lib/admin";
import {
  buildReferralShareMessage,
  buildReferralShareUrl,
} from "@/lib/referralShare";
import { applyThemePreference } from "@/lib/theme";
import { CardPage } from "@/components/CardPage";
import { FormSkeleton } from "@/components/skeletons/AppSkeletons";
import { PageShell } from "@/components/PageShell";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import { AppearanceSwitcher } from "@/components/AppearanceSwitcher";
import { LIGHT_MODE_ENABLED } from "@/lib/themeMode";
import AvatarCropDialog from "@/components/AvatarCropDialog";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { COUNTRIES, countryByCode, flagFor, type Country } from "@/lib/countries";
import { FaceMark } from "@/components/FaceMark";

/**
 * Profile page — redesigned to match mobile `profile_view.dart`.
 *
 * - Drops the loud display-name title; the page leads with the
 *   104pt avatar.
 * - Avatar has a thin border + accent-tinted pencil disc badge for
 *   edit (not the loud amber camera).
 * - Email under the avatar in small muted text.
 * - Grouped settings card with hairline-divided rows: Name + Country.
 *   Country row has flag + name + chevron.
 * - Save button below the card.
 * - Sign-out is a red text link at the bottom, not a primary CTA.
 *
 * Desktop refinements:
 * - Container widens to `max-w-2xl` so the form doesn't feel cramped
 *   on a wide canvas.
 * - Each group (Profile / Details / Account) gets a left-aligned
 *   small-caps section header.
 * - Country picker swaps to a shadcn Command palette inside a Dialog
 *   on md+ — searchable list with keyboard nav (↑/↓/Enter). Mobile
 *   keeps the bottom Sheet picker.
 */
export default function Settings() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [me, setMe] = useState<UserMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [countryOpen, setCountryOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  // The photo waiting to be framed — non-null means the cropper is open.
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);

  const session = authClient.getSession();

  const { data: entitlement, refetch: refetchEntitlement } = useQuery({
    queryKey: ["entitlement"],
    queryFn: getEntitlement,
    staleTime: 30_000,
  });

  // Hydrate the page from the server profile once. After that the
  // user's typing wins so a stale refetch doesn't clobber edits.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const profile = await getMe();
        if (cancelled) return;
        setMe(profile);
        if (!hydrated) {
          setDisplayName(profile.display_name?.trim() || "");
          setCountryCode(profile.country ?? null);
          setAvatarUrl(profile.photo_url || null);
          setHydrated(true);
        }
      } catch (e) {
        if (!cancelled) toast.error(e instanceof Error ? e.message : "Could not load your profile.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(silent = false) {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateMe({
        display_name: displayName.trim() || undefined,
        country: countryCode ?? null,
        photo_url: avatarUrl,
      });
      setMe(updated);
      if (!silent) toast.success("Saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhoto(dataUrl: string) {
    setCropFile(null);
    setUploading(true);
    try {
      const updated = await updateMe({ photo_url: dataUrl });
      setMe(updated);
      setAvatarUrl(updated.photo_url || null);
      toast.success("Photo updated.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't upload photo.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSignOut() {
    setSignOutBusy(true);
    try {
      await authClient.signOut();
      applyThemePreference("dark");
      navigate("/");
    } finally {
      setSignOutBusy(false);
    }
  }

  if (loading) {
    return (
      <PageShell className="px-6 py-16">
        <div className="mx-auto w-full max-w-xl">
          <FormSkeleton lines={5} />
        </div>
      </PageShell>
    );
  }

  const faceName = displayName || me?.email || null;
  const country = countryByCode(countryCode);

  return (
    <CardPage
      title={t("settings.title")}
      onBack={() => navigate("/home")}
      maxWidth="sm:max-w-xl"
      bodyClassName="sm:px-6 sm:pb-8"
    >
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          // Cleared so picking the same file twice still fires a change.
          e.target.value = "";
          if (f) setCropFile(f);
        }}
      />

      <div className="grid gap-5">
        {/* Account */}
        <div>
          <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            {t("settings.account")}
          </p>
          <div className="flex flex-col items-center gap-2 rounded-2xl surface-panel elev-tile border border-border p-5">
            <div className="relative self-center">
              <div className="h-20 w-20 overflow-hidden rounded-full border border-border bg-secondary/60 lg:h-24 lg:w-24">
                <UserAvatarImg
                  src={avatarUrl}
                  className="h-full w-full object-cover"
                  fallback={
                    <div className="flex h-full w-full items-center justify-center font-serif text-3xl text-primary">
                      <FaceMark name={faceName} />
                    </div>
                  }
                />
              </div>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={uploading}
                aria-label={t("settings.changePhoto")}
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-fill text-primary-foreground shadow-md transition hover:scale-105 disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                )}
              </button>
            </div>
            <p className="mt-1 truncate text-center text-sm font-medium text-cream">
              {displayName || t("settings.setAName")}
            </p>
            <p className="truncate text-center text-xs text-muted-foreground">{me?.email}</p>
            <div className="mt-3 w-full space-y-3">
              {LIGHT_MODE_ENABLED && <AppearanceSwitcher />}
              <LanguageSwitcher />
            </div>
          </div>
        </div>

        {/* Details */}
        <div className="space-y-2">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            {t("settings.details")}
          </p>
          <div className="overflow-hidden rounded-2xl surface-panel elev-tile border border-border">
            <div className="flex items-center px-4 py-3">
              <span className="w-20 shrink-0 text-sm text-muted-foreground">{t("settings.name")}</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={40}
                placeholder={t("settings.namePlaceholder")}
                className="flex-1 bg-transparent text-[15px] text-cream placeholder:text-muted-foreground/60 focus:outline-none"
              />
            </div>
            <div className="ml-4 h-px bg-border/60" />
            <button
              type="button"
              onClick={() => setCountryOpen(true)}
              className="flex w-full items-center px-4 py-3 text-left transition hover:bg-white/[0.025]"
            >
              <span className="w-20 shrink-0 text-sm text-muted-foreground">{t("settings.country")}</span>
              {country && (
                <span className="mr-2 text-lg" aria-hidden>
                  {flagFor(country.code)}
                </span>
              )}
              <span className={cn("flex-1 text-[15px]", country ? "text-cream" : "text-muted-foreground")}>
                {country?.name ?? t("settings.tapToPick")}
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
            {entitlement && (
              <>
                <div className="ml-4 h-px bg-border/60" />
                <div className="flex items-center px-4 py-3">
                  <span className="w-20 shrink-0 text-sm text-muted-foreground">Plan</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] text-cream">{entitlement.account_tier_label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Pay via {paymentRailLabel(entitlement.payment_provider)}
                      {entitlement.date_pack_remaining + entitlement.long_pack_remaining > 0
                        ? ` · ${entitlement.remaining_passes} credit${entitlement.remaining_passes === 1 ? "" : "s"} left`
                        : ""}
                    </p>
                  </div>
                </div>
                <div className="ml-4 h-px bg-border/60" />
                <form
                  className="flex items-center gap-2 px-4 py-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void (async () => {
                      if (!promoCode.trim()) return;
                      setPromoBusy(true);
                      try {
                        const res = await redeemPromoCode(promoCode.trim());
                        toast.success(res.message);
                        setPromoCode("");
                        void refetchEntitlement();
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Invalid code");
                      } finally {
                        setPromoBusy(false);
                      }
                    })();
                  }}
                >
                  <span className="w-20 shrink-0 text-sm text-muted-foreground">Promo</span>
                  <input
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="Enter code"
                    className="flex-1 min-w-0 bg-transparent text-[15px] text-cream placeholder:text-muted-foreground outline-none uppercase"
                  />
                  <button
                    type="submit"
                    disabled={promoBusy || !promoCode.trim()}
                    className="text-xs font-medium text-rosegold disabled:opacity-40"
                  >
                    Apply
                  </button>
                </form>
              </>
            )}
          </div>

          {error && <p className="text-sm text-rose">{error}</p>}

          <button
            type="button"
            onClick={() => void save(false)}
            disabled={saving}
            className="btn-primary mt-3 flex w-full items-center justify-center gap-2 rounded-[1.15rem] py-3 font-semibold disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Save
          </button>
        </div>

        {/* Invite */}
        <div>
          {me ? <InviteSection me={me} inviterName={displayName} className="mt-0" /> : null}
          {session?.user.is_admin && (
            <Link
              to="/admin"
              className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-cream transition"
            >
              Platform admin →
            </Link>
          )}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
        <p className="text-[10px] tracking-[0.25em] uppercase text-muted-foreground/50">
          <Link to="/privacy" className="hover:text-cream transition-colors">Privacy</Link>
          <span className="mx-2 opacity-60" aria-hidden>·</span>
          <Link to="/terms" className="hover:text-cream transition-colors">Terms</Link>
        </p>
        <button
          type="button"
          onClick={() => setSignOutOpen(true)}
          className="rounded-full px-4 py-2 text-sm font-medium text-rose transition hover:bg-rose/10"
        >
          Sign out
        </button>
      </div>

      <CountryPicker
        open={countryOpen}
        onOpenChange={setCountryOpen}
        current={countryCode}
        onPick={(c) => {
          setCountryCode(c.code);
          setCountryOpen(false);
        }}
      />

      <AvatarCropDialog
        file={cropFile}
        onCancel={() => setCropFile(null)}
        onConfirm={(dataUrl) => void uploadPhoto(dataUrl)}
      />

      <Sheet open={signOutOpen} onOpenChange={setSignOutOpen}>
        <SheetContent
          side="bottom"
          className="bg-card border-border rounded-t-3xl"
        >
          <SheetHeader>
            <SheetTitle className="text-cream">Sign out?</SheetTitle>
          </SheetHeader>
          <p className="mt-2 text-sm text-muted-foreground">You can sign back in any time.</p>
          <div className="mt-5 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setSignOutOpen(false)}
              className="rounded-full px-4 py-2 text-sm text-muted-foreground hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signOutBusy}
              className="rounded-full px-4 py-2 text-sm font-medium text-rose hover:bg-rose/10 disabled:opacity-50"
            >
              {signOutBusy ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </CardPage>
  );
}

/* ─────────────────────── Invite section ─────────────────────── */

/** Friend invite card — share `dateroom.io/r/{code}` from the profile.
 *  Primary source: `referral_code` on GET /v1/users/me (works on older
 *  API deploys). Optional GET /v1/users/me/referrals enriches with count. */
function InviteSection({
  me,
  inviterName,
  className,
}: {
  me: UserMe;
  inviterName: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const { data: refs } = useQuery({
    queryKey: ["referrals"],
    queryFn: getReferrals,
    retry: false,
    staleTime: 60_000,
  });

  const shareUrl =
    (me.referral_code ? buildReferralShareUrl(me.referral_code) : null) ??
    refs?.share_url ??
    null;
  const referredCount = refs?.referred_count ?? 0;

  async function copy() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Invite link copied.");
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy.");
    }
  }

  async function share() {
    if (!shareUrl) return;
    const text = buildReferralShareMessage(shareUrl, inviterName);
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: "Join me on DateRoom", text, url: shareUrl });
        return;
      } catch {
        return;
      }
    }
    await copy();
  }

  return (
    <div className={cn("mt-8 space-y-2", className)}>
      <p className="px-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        Invite
      </p>
      <div className="overflow-hidden rounded-2xl surface-panel elev-tile border border-border p-4">
        {!shareUrl ? (
          <p className="text-sm text-muted-foreground">
            Your invite link is loading. Pull to refresh or try again in a moment.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <Gift className="h-5 w-5 text-rosegold" aria-hidden />
              <p className="flex-1 text-[15px] font-medium text-cream">Invite a friend to DateRoom</p>
              {referredCount > 0 && (
                <span className="rounded-full border border-rosegold/25 bg-rosegold/10 px-2.5 py-1 text-[11px] font-semibold text-rosegold">
                  {referredCount} joined
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Share your personal link. Friends land on DateRoom.io and can sign up from there.
            </p>
            <button
              type="button"
              onClick={() => void copy()}
              className="mt-3 flex w-full items-center gap-2 rounded-xl border border-border bg-background/60 px-3 py-2.5 text-left transition hover:border-rosegold/40"
            >
              <span className="flex-1 truncate font-mono text-sm text-rosegold">
                {shareUrl}
              </span>
              {copied ? (
                <Check className="h-4 w-4 text-rosegold" aria-hidden />
              ) : (
                <Copy className="h-4 w-4 text-muted-foreground" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => void share()}
              className="btn-primary mt-3 flex w-full items-center justify-center gap-2 rounded-[1.15rem] py-3 font-semibold"
            >
              <Share2 className="h-4 w-4" aria-hidden />
              Share invite
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────── Country picker ─────────────────────── */

/**
 * Country picker. On mobile, a bottom Sheet with a search field —
 * familiar shape, `useSafeArea`-ish capping at 80vh so it stays under
 * the status bar. On desktop, a shadcn Command palette inside a Dialog
 * — fuzzy search, ↑/↓ keyboard nav, Enter to select.
 */
function CountryPicker(props: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  current: string | null;
  onPick: (c: Country) => void;
}) {
  const isMobile = useIsMobile();
  return isMobile ? <CountryPickerSheet {...props} /> : <CountryPickerCommand {...props} />;
}

function CountryPickerSheet({
  open,
  onOpenChange,
  current,
  onPick,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  current: string | null;
  onPick: (c: Country) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = q
    ? COUNTRIES.filter(
        (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
      )
    : COUNTRIES;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="bg-card border-border rounded-t-3xl max-h-[80vh] flex flex-col"
      >
        <SheetHeader className="pb-2">
          <SheetTitle className="text-cream">Country</SheetTitle>
        </SheetHeader>
        <div className="relative pb-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            autoFocus
            className="focus-ring w-full rounded-xl border border-transparent bg-secondary/60 py-2.5 pl-10 pr-9 text-sm text-cream placeholder:text-muted-foreground/70 focus:border-primary/30"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="-mx-6 flex-1 overflow-y-auto">
          <ul className="px-2">
            {filtered.map((c) => {
              const selected = c.code === current;
              return (
                <li key={c.code}>
                  <button
                    type="button"
                    onClick={() => onPick(c)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition",
                      selected ? "bg-primary/15 text-cream" : "text-cream hover:bg-white/[0.04]",
                    )}
                  >
                    <span className="text-lg" aria-hidden>{flagFor(c.code)}</span>
                    <span className="flex-1 text-[15px]">{c.name}</span>
                    <span className="text-[11px] tracking-wider text-muted-foreground">{c.code}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CountryPickerCommand({
  open,
  onOpenChange,
  current,
  onPick,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  current: string | null;
  onPick: (c: Country) => void;
}) {
  // Pre-sort so the currently-selected country floats to the top
  // when the palette opens — small affordance, big payoff for
  // repeat opens.
  const orderedCountries = useMemo(() => {
    if (!current) return COUNTRIES;
    const sel = COUNTRIES.find((c) => c.code === current);
    if (!sel) return COUNTRIES;
    return [sel, ...COUNTRIES.filter((c) => c.code !== current)];
  }, [current]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg border-border bg-card p-0 text-cream">
        <DialogHeader className="px-4 pt-4">
          <DialogTitle className="text-cream font-serif text-lg italic">Country</DialogTitle>
        </DialogHeader>
        <Command
          // CMDK's default value filter handles fuzzy matching across name + code.
          className="bg-transparent"
          filter={(value, search) =>
            value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
          }
        >
          <CommandInput placeholder="Search…" autoFocus className="text-cream" />
          <CommandList className="max-h-[420px]">
            <CommandEmpty>No matches.</CommandEmpty>
            <CommandGroup>
              {orderedCountries.map((c) => {
                const selected = c.code === current;
                return (
                  <CommandItem
                    key={c.code}
                    // Value gates the filter; include both code and name so
                    // typing either matches.
                    value={`${c.name} ${c.code}`}
                    onSelect={() => onPick(c)}
                    className={cn(
                      "gap-3 text-cream aria-selected:bg-primary/15 aria-selected:text-cream",
                      selected && "text-primary",
                    )}
                  >
                    <span className="text-lg" aria-hidden>{flagFor(c.code)}</span>
                    <span className="flex-1 text-[14px]">{c.name}</span>
                    <span className="text-[11px] tracking-wider text-muted-foreground">{c.code}</span>
                    {selected && <Check className="h-4 w-4 text-primary" aria-hidden />}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
