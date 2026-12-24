import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { CodeSlots } from "@/components/CodeSlots";
import { cleanCode, cleanPin } from "@/lib/roomCode";

/** Room code + PIN, straight to the invite. Same fields as /join, without leaving the page. */
export function JoinForm({ autoFocus = false, wide = false }: { autoFocus?: boolean; wide?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const codeRef = useRef<HTMLInputElement | null>(null);
  const pinRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const id = setTimeout(() => codeRef.current?.focus(), 50);
    return () => clearTimeout(id);
  }, [autoFocus]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6 || pin.length !== 4) {
      setError(true);
      return;
    }
    navigate(`/i/${code}/${pin}`);
  }

  return (
    // The slots use app tokens, which turn to dark ink in the light theme.
    <form onSubmit={submit} className="surface-dark space-y-5">
      <p className="text-center text-[15px] text-[#c9bcae]">{t("landing2.join.hint")}</p>
      <div dir="ltr" className={cn("flex flex-col gap-5", wide && "sm:flex-row sm:justify-between")}>
        <CodeSlots
          label={t("landing2.join.code")}
          length={6}
          value={code}
          onChange={(v) => {
            const next = cleanCode(v);
            setCode(next);
            setError(false);
            if (next.length === 6) pinRef.current?.focus();
          }}
          inputRef={codeRef}
          autoComplete="off"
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
        />
      </div>
      {error && <p role="alert" className="text-center text-[15px] text-lppeach">{t("landing2.join.error")}</p>}
      <button type="submit" className="lp-btn w-full">{t("landing2.join.submit")}</button>
    </form>
  );
}
