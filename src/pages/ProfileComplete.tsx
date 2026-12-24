import { tx } from "@/i18n/tx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { CardPage } from "@/components/CardPage";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import AvatarCropDialog from "@/components/AvatarCropDialog";
import { authClient } from "@/lib/authClient";
import { getMe, updateMe, type UserMe } from "@/lib/users";
import { FaceMark } from "@/components/FaceMark";

/**
 * First-run profile gate.
 *
 * The AuthGuard funnels users here once signed in if their backend
 * profile_complete flag is false (missing display name OR not
 * age-verified). Photo is optional — every other field is required.
 *
 * After PATCH /users/me, we refresh the cached auth session so the
 * guard stops routing the user back here, then push them on to
 * the original target via ?next= (defaults to /home).
 */
export default function ProfileComplete() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/home";
  const photoInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const [me, setMe] = useState<UserMe | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [confirmAdult, setConfirmAdult] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  // The photo waiting to be framed — non-null means the cropper is open.
  const [cropFile, setCropFile] = useState<File | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const profile = await getMe();
        if (cancelled) return;
        setMe(profile);
        const name =
          profile.display_name?.trim() ||
          profile.email?.split("@")[0] ||
          "";
        setDisplayName(name);
        setPhotoUrl(profile.photo_url);
        if (profile.age_verified) {
          setConfirmAdult(true);
        }
        if (!cancelled && profile.age_verified && name.length > 0) {
          authClient.applyProfileFromMe(profile);
          navigate(next, { replace: true });
          return;
        }
      } catch {
        /* surface generic state */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, next]);

  const faceName = displayName || me?.email || null;

  function onCroppedPhoto(dataUrl: string) {
    setCropFile(null);
    setPhotoUrl(dataUrl);
  }

  const canSubmit =
    !busy && displayName.trim().length >= 1 && confirmAdult;

  async function handleSave() {
    setBusy(true);
    try {
      const updated = await updateMe({
        display_name: displayName.trim(),
        photo_url: photoUrl ?? null,
        confirm_adult: true,
      });
      // Update the cached session immediately so AuthGuard does not
      // loop us back here if /session is slow or fails.
      authClient.applyProfileFromMe(updated);
      await authClient.refreshUser();
      // Invalidate the react-query 'me' cache so any consumer that
      // reads from getMe() (Home avatar, Settings, profile menu)
      // refetches the new display_name + photo_url on next render.
      queryClient.invalidateQueries({ queryKey: ["me"] });
      navigate(next, { replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? tx(e.message) : t("app.setup.saveError"));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <CardPage maxWidth="sm:max-w-md">
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 text-primary animate-spin" aria-hidden />
        </div>
      </CardPage>
    );
  }

  return (
    <CardPage
      title={t("app.setup.title")}
      maxWidth="sm:max-w-md"
      bodyClassName="space-y-6"
    >
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={t("app.setup.photo")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          // Cleared so re-picking the same file still fires a change — easy
          // to hit after cancelling the cropper.
          e.target.value = "";
          if (f) setCropFile(f);
        }}
      />

      <AvatarCropDialog
        file={cropFile}
        onCancel={() => setCropFile(null)}
        onConfirm={onCroppedPhoto}
      />

      <p className="leading-relaxed text-muted-foreground">{t("app.setup.intro")}</p>

      <button
        type="button"
        onClick={() => photoInputRef.current?.click()}
        className="focus-ring flex w-full items-center gap-4 rounded-2xl text-start"
      >
        <span className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary/50 bg-secondary font-serif font-medium text-3xl text-primary">
          <UserAvatarImg
            src={photoUrl}
            alt=""
            className="h-full w-full object-cover"
            fallback={<span><FaceMark name={faceName} /></span>}
          />
        </span>
        <span className="flex items-center gap-2 text-primary underline underline-offset-4">
          <Camera className="h-4 w-4" aria-hidden />
          {photoUrl ? t("app.setup.changePhoto") : t("app.setup.addPhoto")}
        </span>
      </button>

      <div className="space-y-2">
        <label htmlFor="pc-name" className="block text-[15px] text-muted-foreground">{t("app.setup.name")}</label>
        <input
          id="pc-name"
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder={t("app.setup.namePlaceholder")}
          maxLength={30}
          autoComplete="given-name"
          className="at-door-field"
          required
        />
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={confirmAdult}
          onChange={(e) => setConfirmAdult(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-[#edc594]"
        />
        <span>{t("app.setup.adult")}</span>
      </label>

      <button type="button" onClick={handleSave} disabled={!canSubmit} className="lp-btn w-full">
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {busy ? t("app.setup.saving") : t("common.continue")}
      </button>

      <p className="text-center text-sm text-muted-foreground">
        <Link to="/privacy" className="underline underline-offset-4 hover:text-cream">{t("nav.privacy")}</Link>
        {" · "}
        <Link to="/terms" className="underline underline-offset-4 hover:text-cream">{t("nav.terms")}</Link>
      </p>
    </CardPage>
  );
}
