import { tx } from "@/i18n/tx";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import {
  authClient,
  authConfigured,
  fetchAuthConfig,
  type AuthConfig,
} from "@/lib/authClient";
import { clearPendingReferral, getPendingReferral } from "@/lib/pendingReferral";
import { captureSignupSource, clearSignupSource, getSignupSource } from "@/lib/signupSource";
import { throughTheDoor } from "@/lib/throughTheDoor";
import { AtTheDoor } from "@/components/AtTheDoor";
import { CodeSlots } from "@/components/CodeSlots";
import { AppleIcon, GoogleIcon } from "@/components/icons/AuthProviderIcons";

const REDIRECT_KEY = "post_auth_redirect";
const RESEND_SECONDS = 30;

/** Where to land after auth completes. Validated to be a same-origin path.
 * Accepts both `?next=` (the canonical param used everywhere else) and
 * `?redirect=` (legacy, kept for any old in-app links). */
function intendedRedirect(params: URLSearchParams): string {
  const raw = params.get("next") ?? params.get("redirect");
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/home";
}

/**
 * Two-stage sign-in: enter email → request OTP → enter 6-digit code from
 * the email → the door opens. The same email also contains a same-device
 * magic link (handled by AuthCallback.tsx). Cross-device users (open the
 * email on a phone instead of this browser) fall back to the code path here.
 */
export default function Auth() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [wait, setWait] = useState(0);
  const [open, setOpen] = useState(false);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const codeRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void fetchAuthConfig().then(setAuthConfig);
  }, []);
  // `?src=recap_hook` etc. on the way in: kept until a sign-in completes.
  useEffect(() => {
    captureSignupSource(window.location.search);
  }, []);
  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);
  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  function stashRedirect() {
    try {
      sessionStorage.setItem(REDIRECT_KEY, intendedRedirect(searchParams));
    } catch {
      /* ignore */
    }
  }

  /** The reason sign-in can't work on this server, if there is one. */
  function blocked(provider?: "google" | "apple"): string | null {
    if (!authConfigured()) return t("auth.notConfigured");
    if (authConfig && !authConfig.jwt_configured) return t("auth.serverNotConfigured");
    if (provider === "google" && authConfig && !authConfig.google_enabled) return t("auth.googleNotConfigured");
    if (provider === "apple" && authConfig && !authConfig.apple_enabled) return t("auth.appleNotConfigured");
    return null;
  }

  function handleProvider(provider: "google" | "apple") {
    const reason = blocked(provider);
    setError(reason);
    if (reason) return;
    stashRedirect();
    if (provider === "google") authClient.signInWithGoogle();
    else authClient.signInWithApple();
  }

  async function sendCode(again: boolean) {
    const reason = blocked();
    setError(reason);
    setResent(false);
    if (reason || !email.trim() || loading) return;
    setLoading(true);
    try {
      stashRedirect();
      await authClient.requestOtp(email.trim(), getPendingReferral());
      setCode("");
      setStep("code");
      setResent(again);
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(err instanceof Error ? tx(err.message) : t("auth.couldNotSendCode"));
    } finally {
      setLoading(false);
    }
  }

  const verify = useCallback(
    async (digits: string) => {
      setLoading(true);
      setError(null);
      setResent(false);
      try {
        await authClient.verifyOtp(email.trim(), digits, getPendingReferral(), getSignupSource());
      } catch (err) {
        setError(err instanceof Error ? tx(err.message) : t("auth.invalidCode"));
        setCode("");
        setLoading(false);
        codeRef.current?.focus();
        return;
      }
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
      setOpen(true);
      await throughTheDoor();
      navigate(dest, { replace: true });
    },
    [email, navigate, t],
  );

  function onCode(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits) setError(null);
    if (digits.length === 6 && !loading) void verify(digits);
  }

  const problem = error && (
    <p id="auth-error" role="alert" className="text-[15px] leading-relaxed text-[#f8d3ab]">
      {error}
    </p>
  );

  return (
    <AtTheDoor open={open}>
      {step === "code" ? (
        <>
          <h1 className="lp-serif text-[1.95rem] font-medium leading-tight sm:text-[2.5rem]">{t("auth.checkEmail")}</h1>
          <p className="mt-3 break-words leading-relaxed text-[#e4d8ca]">
            {t("auth.codeSubtitle", { email: email.trim() })}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 6 && !loading) void verify(code);
            }}
            className="mt-7 space-y-5"
          >
            <CodeSlots
              label={t("auth.codePlaceholder")}
              length={6}
              value={code}
              onChange={onCode}
              inputRef={codeRef}
              inputMode="numeric"
              autoComplete="one-time-code"
              disabled={loading}
              errorId={error ? "auth-error" : undefined}
              align="start"
            />
            {problem}
            <button type="submit" disabled={loading || code.length !== 6} className="lp-btn w-full">
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {loading ? t("auth.verifying") : t("auth.signIn")}
            </button>
          </form>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-[15px]">
            <button
              type="button"
              disabled={wait > 0 || loading}
              onClick={() => void sendCode(true)}
              className="lp-textlink tabular-nums disabled:no-underline disabled:opacity-75"
            >
              {wait > 0 ? t("auth.resendIn", { seconds: wait }) : t("auth.resend")}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setStep("email");
                setCode("");
                setError(null);
                setResent(false);
              }}
              className="lp-textlink"
            >
              {t("auth.useDifferentEmail")}
            </button>
          </div>
          <p role="status" className="min-h-6 text-[15px] text-[#e4d8ca]">{resent ? t("auth.resent") : ""}</p>
        </>
      ) : (
        <>
          <h1 className="lp-serif text-[1.95rem] font-medium leading-tight sm:text-[2.5rem]">{t("auth.title")}</h1>
          <p className="mt-3 leading-relaxed text-[#e4d8ca]">{t("auth.newHere")}</p>

          <div className="mt-7 flex flex-col gap-3">
            <button type="button" onClick={() => handleProvider("google")} className="lp-btn-line w-full">
              <GoogleIcon className="h-5 w-5 shrink-0" />
              {t("auth.continueWithGoogle")}
            </button>
            <button type="button" onClick={() => handleProvider("apple")} className="lp-btn-line w-full">
              <AppleIcon className="h-5 w-5 shrink-0" />
              {t("auth.continueWithApple")}
            </button>
          </div>

          <div className="my-4 flex items-center gap-3 text-sm text-[#e4d8ca]">
            <span className="h-px flex-1 bg-[#edc594]/30" />
            {t("auth.or")}
            <span className="h-px flex-1 bg-[#edc594]/30" />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCode(false);
            }}
            className="space-y-3"
          >
            <label htmlFor="auth-email" className="block text-[15px] text-[#e4d8ca]">{t("auth.email")}</label>
            <input
              id="auth-email"
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
              }}
              placeholder={t("auth.emailPlaceholder")}
              className="at-door-field rtl:text-end"
              required
              autoComplete="email"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "auth-error" : undefined}
            />
            {problem}
            <button type="submit" disabled={loading || !email.trim()} className="lp-btn w-full">
              {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {loading ? t("auth.sending") : t("auth.sendCode")}
            </button>
          </form>

          <p className="mt-5 text-sm leading-relaxed text-[#e4d8ca]">
            {t("auth.adult")}{" "}
            <Link to="/privacy" className="underline underline-offset-4 hover:text-lpcream">{t("nav.privacy")}</Link>
            {" · "}
            <Link to="/terms" className="underline underline-offset-4 hover:text-lpcream">{t("nav.terms")}</Link>
          </p>
        </>
      )}
    </AtTheDoor>
  );
}
