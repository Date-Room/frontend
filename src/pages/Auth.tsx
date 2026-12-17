import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Loader2, ChevronLeft, Mail, MailCheck } from "lucide-react";
import {
  authClient,
  authConfigured,
  fetchAuthConfig,
  type AuthConfig,
} from "@/lib/authClient";
import { clearPendingReferral, getPendingReferral } from "@/lib/pendingReferral";
import { captureSignupSource, clearSignupSource, getSignupSource } from "@/lib/signupSource";
import { toast } from "sonner";
import { PageShell } from "@/components/PageShell";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { AppleIcon, GoogleIcon } from "@/components/icons/AuthProviderIcons";
import { cn } from "@/lib/utils";

const oauthBtnClass =
  "focus-ring relative flex w-full items-center justify-center gap-3 rounded-xl border border-white/[0.16] bg-white/[0.10] py-3.5 text-sm font-medium text-ondark backdrop-blur-sm transition-all duration-200 hover:border-white/[0.28] hover:bg-white/[0.16] hover:-translate-y-px sm:rounded-[1.15rem]";

const REDIRECT_KEY = "post_auth_redirect";

/** Where to land after auth completes. Validated to be a same-origin path.
 * Accepts both `?next=` (the canonical param used everywhere else) and
 * `?redirect=` (legacy, kept for any old in-app links). */
function intendedRedirect(params: URLSearchParams): string {
  const raw = params.get("next") ?? params.get("redirect");
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/home";
}

/**
 * Two-stage sign-in: enter email → request OTP → enter 6-digit code from
 * the email → done. The same email also contains a same-device magic
 * link (handled by AuthCallback.tsx). Cross-device users (open the email
 * on a phone instead of this browser) fall back to the code path here.
 */
export default function Auth() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [loading, setLoading] = useState(false);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);

  useEffect(() => {
    void fetchAuthConfig().then(setAuthConfig);
  }, []);
  // `?src=recap_hook` etc. on the way in: kept until a sign-in completes.
  useEffect(() => {
    captureSignupSource(window.location.search);
  }, []);

  function stashRedirect() {
    try {
      sessionStorage.setItem(REDIRECT_KEY, intendedRedirect(searchParams));
    } catch {
      /* ignore */
    }
  }

  function ensureServerAuth(): boolean {
    if (!authConfigured()) {
      toast.error(t("auth.notConfigured"));
      return false;
    }
    if (authConfig && !authConfig.jwt_configured) {
      toast.error(t("auth.serverNotConfigured"));
      return false;
    }
    return true;
  }

  function handleGoogle() {
    if (!ensureServerAuth()) return;
    if (authConfig && !authConfig.google_enabled) {
      toast.error(t("auth.googleNotConfigured"));
      return;
    }
    stashRedirect();
    authClient.signInWithGoogle();
  }

  function handleApple() {
    if (!ensureServerAuth()) return;
    if (authConfig && !authConfig.apple_enabled) {
      toast.error(t("auth.appleNotConfigured"));
      return;
    }
    stashRedirect();
    authClient.signInWithApple();
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    if (!ensureServerAuth()) return;
    setLoading(true);
    try {
      stashRedirect();
      await authClient.requestOtp(email.trim(), getPendingReferral());
      setStep("code");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("auth.couldNotSendCode"));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6) return;
    setLoading(true);
    try {
      await authClient.verifyOtp(email.trim(), code, getPendingReferral(), getSignupSource());
      // Attribution attempted — clear so a subsequent unrelated sign-in
      // on this browser isn't mis-credited.
      clearPendingReferral();
      clearSignupSource();
      // Where to land — same as AuthCallback.
      let dest = "/home";
      try {
        const stashed = sessionStorage.getItem(REDIRECT_KEY);
        if (stashed && stashed.startsWith("/") && !stashed.startsWith("//")) dest = stashed;
        sessionStorage.removeItem(REDIRECT_KEY);
      } catch {
        /* ignore */
      }
      navigate(dest, { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("auth.invalidCode"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageShell tone="dark" className="flex items-center justify-center px-6 overflow-hidden">
      <div className="absolute inset-0 z-0">
        {/* No page-coloured wash over the photo — the cards are glass and sit
            on it directly. What is here instead is a plain dark vignette: it
            keeps the candlelit middle vivid while pulling the bright edges
            down far enough for the fine print to survive on bare image. */}
        <img src="/lobby-hero.png" alt="" className="h-full w-full scale-105 object-cover" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_25%,rgba(0,0,0,0.45)_100%)]" />
      </div>

      <Link
        to="/"
        className="fixed z-30 top-[max(1rem,env(safe-area-inset-top))] left-[max(1rem,env(safe-area-inset-left))] sm:top-8 sm:left-8 inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/45 px-4 py-2.5 text-sm font-medium text-ondark shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors hover:border-white/35 hover:bg-black/60 hover:text-ondark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rosegold/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background group"
      >
        <ChevronLeft
          className="h-4 w-4 shrink-0 text-rosegold group-hover:-translate-x-0.5 transition-transform"
          aria-hidden
        />
        <span className="tracking-wide">Back to site</span>
      </Link>

      <div className="relative z-10 w-full max-w-md animate-scale-in sm:max-w-lg lg:max-w-xl">
        <div className="auth-card rounded-[1.75rem] px-6 py-7 sm:rounded-[2.25rem] sm:px-10 sm:py-9 lg:px-12 lg:py-10">
          <div className="mb-4 flex justify-center sm:mb-5">
            <div className="h-2 w-2 animate-pulse-glow rounded-full bg-rosegold" />
          </div>

          {step === "code" ? (
            <div className="space-y-6 animate-float-up">
              <div className="space-y-4 text-center">
                <div
                  className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 ring-1 ring-primary/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  aria-hidden
                >
                  <MailCheck className="h-7 w-7 text-primary" />
                </div>
                <div className="space-y-2">
                  <h1 className="font-serif text-3xl italic leading-tight tracking-tight text-cream sm:text-[2rem]">
                    {t("auth.checkEmail")}
                  </h1>
                  <p className="mx-auto max-w-sm text-sm font-light leading-relaxed text-muted-foreground">
                    {t("auth.codeHint")}
                  </p>
                </div>
                <p
                  className="mx-auto inline-block max-w-full truncate rounded-full border border-white/[0.12] bg-white/[0.06] px-4 py-1.5 text-sm font-medium text-cream shadow-inner shadow-black/20"
                  title={email.trim()}
                >
                  {email.trim()}
                </p>
              </div>

              <form onSubmit={handleVerifyCode} className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="auth-code"
                    className="block text-center text-[11px] font-medium uppercase tracking-[0.28em] text-muted-foreground"
                  >
                    {t("auth.codePlaceholder")}
                  </label>
                  <input
                    id="auth-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="······"
                    className="auth-input auth-code-input text-center"
                    required
                    autoFocus
                    maxLength={6}
                    aria-describedby="auth-code-hint"
                  />
                  <p id="auth-code-hint" className="text-center text-xs text-muted-foreground/80">
                    {t("auth.codeTapLink")}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={loading || code.length !== 6}
                  className="btn-primary mt-1 flex w-full items-center justify-center gap-3 rounded-xl py-4 font-semibold text-primary-foreground shadow-[0_12px_40px_rgba(232,166,83,0.22)] disabled:cursor-not-allowed disabled:opacity-40 sm:rounded-[1.15rem]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying…
                    </>
                  ) : (
                    <>
                      {t("auth.signIn")}
                      <ArrowRight className="h-4 w-4 opacity-90" aria-hidden />
                    </>
                  )}
                </button>
              </form>

              <div className="flex justify-center border-t border-white/[0.08] pt-5">
                <button
                  type="button"
                  className="auth-mode-switch"
                  onClick={() => {
                    setStep("email");
                    setCode("");
                  }}
                >
                  {t("auth.useDifferentEmail")}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-6 space-y-1.5 text-center sm:mb-7">
                <h1 className="font-serif text-3xl italic leading-tight tracking-tight text-cream">
                  {t("auth.signInTitle")}
                </h1>
                <p className="mx-auto max-w-md text-sm font-light leading-relaxed text-muted-foreground">
                  {t("auth.signInSubtitle")}
                </p>
              </div>

              <div className="space-y-3 mb-5">
                <button
                  type="button"
                  onClick={handleGoogle}
                  className={oauthBtnClass}
                >
                  <GoogleIcon className="h-5 w-5 shrink-0" />
                  {t("auth.continueWithGoogle")}
                </button>
                <button
                  type="button"
                  onClick={handleApple}
                  className={oauthBtnClass}
                >
                  <AppleIcon className="h-5 w-5 shrink-0 text-ondark" />
                  {t("auth.continueWithApple")}
                </button>
              </div>

              <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] text-muted-foreground/60">
                <span className="h-px flex-1 bg-white/10" /> or <span className="h-px flex-1 bg-white/10" />
              </div>

              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-sm text-muted-foreground/90">
                    {t("auth.email")}
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/50"
                      aria-hidden
                    />
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t("auth.emailPlaceholder")}
                      className={cn("auth-input", "pl-11")}
                      required
                      autoComplete="email"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="btn-primary mt-1 flex w-full items-center justify-center gap-2.5 rounded-xl py-4 font-semibold text-primary-foreground shadow-[0_12px_40px_rgba(232,166,83,0.22)] disabled:cursor-not-allowed disabled:opacity-40 sm:rounded-[1.15rem]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Sending…
                    </>
                  ) : (
                    <>
                      {t("auth.sendCode")}
                      <ArrowRight className="h-4 w-4 opacity-90" aria-hidden />
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>

        <p className="mt-5 text-center text-[10px] font-light leading-relaxed tracking-[0.25em] text-ondark/75 [text-shadow:0_1px_4px_rgba(0,0,0,0.85)]">
          By continuing you confirm you are 18 or older.
        </p>
        <p className="mt-2 text-center text-[10px] tracking-[0.25em] uppercase text-ondark/80 [text-shadow:0_1px_4px_rgba(0,0,0,0.85)]">
          <Link to="/privacy" className="transition-colors hover:text-ondark">{t("nav.privacy")}</Link>
          <span className="mx-2 opacity-60" aria-hidden>·</span>
          <Link to="/terms" className="transition-colors hover:text-ondark">{t("nav.terms")}</Link>
        </p>
        <div className="mt-6 flex justify-center">
          <LanguageSwitcher variant="row" />
        </div>
      </div>
    </PageShell>
  );
}
