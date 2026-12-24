import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CardPage } from "@/components/CardPage";
import { CodeSlots } from "@/components/CodeSlots";
import { cleanCode, cleanPin } from "@/lib/roomCode";

/**
 * Manual "Join with code" entry — mirrors mobile's `join_by_code_screen.dart`.
 *
 * Two slot-style inputs: a 6-character Room ID and a 4-digit PIN. Each
 * input is a hidden text field behind a row of visible slot boxes, the
 * iOS 2-factor-code pattern. The code field auto-advances focus to the
 * PIN field on 6 chars; on a 4-digit PIN we auto-submit.
 *
 * Routes to the lobby with the PIN prefilled.
 */
export default function JoinByCode() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // An invite link missing its PIN lands here as /join?code=XXXXXX; keep
  // the code so the guest only has to type the PIN.
  const [code, setCode] = useState(() => cleanCode(params.get("code") ?? ""));
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);

  const codeRef = useRef<HTMLInputElement | null>(null);
  const pinRef = useRef<HTMLInputElement | null>(null);

  // Focus the code field on mount.
  useEffect(() => {
    codeRef.current?.focus();
  }, []);

  // Auto-advance to PIN when code is complete.
  useEffect(() => {
    if (code.length === 6 && document.activeElement !== pinRef.current) {
      pinRef.current?.focus();
    }
  }, [code]);

  const valid = code.length === 6 && pin.length === 4;

  // Auto-submit on PIN completion.
  useEffect(() => {
    if (valid) {
      navigate(`/i/${code}/${pin}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valid]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) {
      setError(true);
      return;
    }
    navigate(`/i/${code}/${pin}`);
  }

  return (
    <CardPage title={t("app.join.title")} onBack={() => navigate(-1)} maxWidth="sm:max-w-md">
      <form onSubmit={submit} className="mx-auto max-w-md space-y-6">
        <p className="text-center text-muted-foreground">{t("landing2.join.hint")}</p>
        <CodeSlots
          label={t("landing2.join.code")}
          length={6}
          value={code}
          onChange={(v) => {
            setCode(cleanCode(v));
            setError(false);
          }}
          inputRef={codeRef}
          autoComplete="off"
          errorId={error ? "join-error" : undefined}
        />
        <CodeSlots
          label={t("landing2.join.pin")}
          length={4}
          value={pin}
          onChange={(v) => {
            setPin(cleanPin(v));
            setError(false);
          }}
          inputRef={pinRef}
          inputMode="numeric"
          obscure
          autoComplete="one-time-code"
          errorId={error ? "join-error" : undefined}
        />
        {error && <p id="join-error" role="alert" className="text-center text-[15px] text-lppeach">{t("landing2.join.error")}</p>}
        <button type="submit" className="lp-btn w-full">{t("landing2.join.submit")}</button>
      </form>
    </CardPage>
  );
}
