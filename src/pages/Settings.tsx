import { tx, useLang } from "@/i18n/tx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ChevronRight,
  Loader2,
  Search,
  X,
  Check,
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
import { COUNTRIES, countryByCode, countryLabel, flagFor, type Country } from "@/lib/countries";
import { FaceMark } from "@/components/FaceMark";

const HEADING = "lp-serif text-2xl font-medium text-cream";
const YOU_FIELD = "at-door-field !h-11 !min-h-11 py-2 text-[15px]";
const YOU_LABEL = "block text-sm text-muted-foreground";
const SETTINGS_PANEL = "editorial-card flex h-full min-h-0 flex-col gap-4 p-5 sm:gap-5 sm:p-6";

/**
 * Edit profile: photo, name, country and language, then the plan and codes,
 * then inviting a friend. The photo saves on its own; name and country save
 * together, and the button only wakes up when one of them has changed.
 *
 * The country picker is a bottom sheet on phones and a searchable palette
 * with keyboard navigation from md up.
 */
export default function Settings() {
  useLang();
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
        if (!cancelled) toast.error(e instanceof Error ? tx(e.message) : t("settings.loadError"));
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
      if (!silent) toast.success(t("settings.saved"));
    } catch (e) {
      setError(e instanceof Error ? tx(e.message) : t("settings.saveError"));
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
      toast.success(t("settings.photoSaved"));
    } catch (e) {
      toast.error(e instanceof Error ? tx(e.message) : t("settings.photoError"));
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
        <div className="mx-auto w-full max-w-xl sm:max-w-3xl lg:max-w-5xl">
          <FormSkeleton lines={5} />
        </div>
      </PageShell>
    );
  }

  const faceName = displayName || me?.email || null;
  const country = countryByCode(countryCode);
  const changed =
    displayName.trim() !== (me?.display_name?.trim() ?? "") || countryCode !== (me?.country ?? null);

  return (
    <CardPage
      title={t("settings.title")}
      onBack={() => navigate("/profile")}
      maxWidth="sm:max-w-3xl lg:max-w-5xl"
      bodyClassName="sm:px-8 sm:pb-8"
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

      <div data-settings-layout className="space-y-10">
        <div data-settings-pair className="grid gap-6 lg:grid-cols-2 lg:items-stretch lg:gap-x-8">
          <section className={SETTINGS_PANEL}>
            <h2 className={HEADING}>{t("settings.you")}</h2>
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              disabled={uploading}
              className="focus-ring flex max-w-full items-center gap-3 rounded-xl text-start"
            >
              <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-primary font-serif text-xl font-medium text-primary-foreground">
                <UserAvatarImg
                  src={avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                  fallback={<span><FaceMark name={faceName} /></span>}
                />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm text-muted-foreground">{me?.email}</span>
                <span className="mt-0.5 flex items-center gap-2 text-sm text-primary underline underline-offset-4">
                  {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                  {t("settings.changePhoto")}
                </span>
              </span>
            </button>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="settings-name" className={YOU_LABEL}>{t("settings.name")}</label>
                <input
                  id="settings-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={40}
                  placeholder={t("settings.namePlaceholder")}
                  autoComplete="given-name"
                  className={YOU_FIELD}
                />
              </div>
              <div className="space-y-1.5">
                <span id="settings-country" className={YOU_LABEL}>{t("settings.country")}</span>
                <button
                  type="button"
                  aria-labelledby="settings-country settings-country-value"
                  onClick={() => setCountryOpen(true)}
                  className={cn(YOU_FIELD, "flex items-center gap-2 text-start")}
                >
                  {country && <span className="text-base" aria-hidden>{flagFor(country.code)}</span>}
                  <span id="settings-country-value" className={cn("flex-1 truncate", !country && "text-muted-foreground")}>
                    {(country && countryLabel(country)) ?? t("settings.tapToPick")}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </div>
            </div>
            {error && <p role="alert" className="text-sm text-rose">{error}</p>}
            <button
              type="button"
              onClick={() => void save(false)}
              disabled={saving || !changed}
              className="lp-btn lp-btn-small mt-auto w-full"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {changed ? t("settings.saveChanges") : t("settings.upToDate")}
            </button>
          </section>

          <section className={SETTINGS_PANEL}>
            <div className="space-y-3">
              <h2 className={HEADING}>{t("settings.language")}</h2>
              <LanguageSwitcher variant="row" />
              {LIGHT_MODE_ENABLED && <AppearanceSwitcher />}
            </div>

            {entitlement && (
              <div className="mt-auto space-y-3 border-t border-primary/20 pt-4">
                <h2 className={HEADING}>{t("settings.planSection")}</h2>
                <p className="text-[15px]">
                  {tx(entitlement.account_tier_label)}
                  <span className="block text-sm text-muted-foreground">
                    {t("settings.payVia", { rail: paymentRailLabel(entitlement.payment_provider) })}
                    {entitlement.date_pack_remaining + entitlement.long_pack_remaining > 0 &&
                      ` ${t("settings.creditsLeft", { count: entitlement.remaining_passes })}`}
                  </span>
                </p>
                <form
                  className="space-y-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void (async () => {
                      if (!promoCode.trim()) return;
                      setPromoBusy(true);
                      try {
                        const res = await redeemPromoCode(promoCode.trim());
                        toast.success(tx(res.message));
                        setPromoCode("");
                        void refetchEntitlement();
                      } catch (err) {
                        toast.error(err instanceof Error ? tx(err.message) : t("settings.invalidCode"));
                      } finally {
                        setPromoBusy(false);
                      }
                    })();
                  }}
                >
                  <label htmlFor="settings-promo" className={YOU_LABEL}>{t("settings.promoCode")}</label>
                  <div className="flex gap-3">
                    <input
                      id="settings-promo"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      placeholder={t("settings.enterCode")}
                      autoComplete="off"
                      className={cn(YOU_FIELD, "min-w-0 flex-1")}
                    />
                    <button type="submit" disabled={promoBusy || !promoCode.trim()} className="lp-btn-line lp-btn-small shrink-0">
                      {t("settings.apply")}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>
        </div>

        {me && <InviteSection me={me} inviterName={displayName} />}
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-primary/20 pt-6 text-[15px] text-muted-foreground">
        <p className="flex flex-wrap gap-x-5 gap-y-1">
          <Link to="/privacy" className="underline underline-offset-4 hover:text-cream">{t("nav.privacy")}</Link>
          <Link to="/terms" className="underline underline-offset-4 hover:text-cream">{t("nav.terms")}</Link>
          {session?.user.is_admin && (
            <Link to="/admin" className="underline underline-offset-4 hover:text-cream">{tx("Platform admin")}</Link>
          )}
        </p>
        <button type="button" onClick={() => setSignOutOpen(true)} className="lp-btn-line shrink-0">{t("common.signOut")}</button>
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
            <SheetTitle className="text-cream">{t("settings.signOutAsk")}</SheetTitle>
          </SheetHeader>
          <p className="mt-2 text-sm text-muted-foreground">{t("settings.signOutText")}</p>
          <div className="mt-5 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setSignOutOpen(false)}
              className="rounded-full px-4 py-2 text-sm text-muted-foreground hover:bg-white/5"
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signOutBusy}
              className="rounded-full px-4 py-2 text-sm font-medium text-rose hover:bg-rose/10 disabled:opacity-50"
            >
              {signOutBusy ? t("settings.signingOut") : t("common.signOut")}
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
}: {
  me: UserMe;
  inviterName: string;
}) {
  useLang();
  const { t } = useTranslation();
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
      toast.success(t("settings.copied"));
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(t("settings.copyError"));
    }
  }

  async function share() {
    if (!shareUrl) return;
    const text = buildReferralShareMessage(shareUrl, inviterName);
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: tx("Join me on DateRoom"), text, url: shareUrl });
        return;
      } catch {
        return;
      }
    }
    await copy();
  }

  return (
    <section data-settings-invite className="mx-auto w-full max-w-md space-y-4 text-center">
      <h2 className={HEADING}>{t("settings.invite")}</h2>
      {!shareUrl ? (
        <p className="text-muted-foreground">{t("settings.inviteLoading")}</p>
      ) : (
        <>
          <p className="text-muted-foreground">
            {t("settings.inviteText")}
            {referredCount > 0 && <span className="block text-primary">{t("settings.joined", { n: referredCount })}</span>}
          </p>
          <button type="button" onClick={() => void copy()} dir="ltr" className="at-door-field flex w-full items-center gap-3 text-start">
            <span className="flex-1 truncate text-primary">{shareUrl}</span>
            {copied ? (
              <Check className="h-4 w-4 text-primary" aria-hidden />
            ) : (
              <Copy className="h-4 w-4 text-muted-foreground" aria-hidden />
            )}
          </button>
          <button type="button" onClick={() => void share()} className="lp-btn-line w-full max-w-sm mx-auto">
            <Share2 className="h-4 w-4" aria-hidden />
            {t("settings.share")}
          </button>
        </>
      )}
    </section>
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
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const filtered = q
    ? COUNTRIES.filter(
        (c) => c.name.toLowerCase().includes(q) || countryLabel(c).toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
      )
    : COUNTRIES;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="bg-card border-border rounded-t-3xl max-h-[80vh] flex flex-col"
      >
        <SheetHeader className="pb-2">
          <SheetTitle className="text-cream">{t("settings.countryTitle")}</SheetTitle>
        </SheetHeader>
        <div className="relative pb-2">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("settings.searchCountry")}
            autoFocus
            className="focus-ring w-full rounded-xl border border-transparent bg-secondary/60 py-2.5 ps-10 pe-9 text-sm text-cream placeholder:text-muted-foreground/70 focus:border-primary/30"
          />
          {query && (
            <button
              type="button"
              aria-label={t("app.clearSearch")}
              onClick={() => setQuery("")}
              className="absolute end-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-white/10"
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
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition",
                      selected ? "bg-primary/15 text-cream" : "text-cream hover:bg-white/[0.04]",
                    )}
                  >
                    <span className="text-lg" aria-hidden>{flagFor(c.code)}</span>
                    <span className="flex-1 text-[15px]">{countryLabel(c)}</span>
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
  const { t } = useTranslation();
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
          <DialogTitle className="text-cream font-serif font-medium text-lg">{t("settings.countryTitle")}</DialogTitle>
        </DialogHeader>
        <Command
          // CMDK's default value filter handles fuzzy matching across name + code.
          className="bg-transparent"
          filter={(value, search) =>
            value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
          }
        >
          <CommandInput placeholder={t("settings.searchCountry")} autoFocus className="text-cream" />
          <CommandList className="max-h-[420px]">
            <CommandEmpty>{t("settings.noCountry")}</CommandEmpty>
            <CommandGroup>
              {orderedCountries.map((c) => {
                const selected = c.code === current;
                return (
                  <CommandItem
                    key={c.code}
                    // Value gates the filter; include both code and name so
                    // typing either matches.
                    value={`${c.name} ${countryLabel(c)} ${c.code}`}
                    onSelect={() => onPick(c)}
                    className={cn(
                      "gap-3 text-cream aria-selected:bg-primary/15 aria-selected:text-cream",
                      selected && "text-primary",
                    )}
                  >
                    <span className="text-lg" aria-hidden>{flagFor(c.code)}</span>
                    <span className="flex-1 text-[14px]">{countryLabel(c)}</span>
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
