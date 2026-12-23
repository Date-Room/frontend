import { tx, useLang } from "@/i18n/tx";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Heart, History, User } from "lucide-react";
import { FaceMark } from "@/components/FaceMark";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import type { UserMe } from "@/lib/users";
import { cn } from "@/lib/utils";

export type Tab = "history" | "rooms" | "profile";

/** The three tabs are real routes, so these are links, not buttons. */
const TABS = [
  { id: "rooms", to: "/home", label: "home.rooms", icon: Heart },
  { id: "history", to: "/recap", label: "home.recap", icon: History },
  { id: "profile", to: "/profile", label: "home.profile", icon: User },
] as const;

/** The landing page's bar, with the line of light under the open tab. */
export function HomeNav({ tab, me }: { tab: Tab; me: UserMe | undefined }) {
  useLang();
  const { t } = useTranslation();
  const name = me?.display_name || me?.email?.split("@")[0];

  return (
    <>
      <header className="lp-nav" data-moved="true">
        <div className="lp-nav-row">
          <Link to="/home" className="flex min-h-11 items-center gap-2.5 text-lpcream">
            <img src="/dateroom-logo.png" alt="" width={32} height={32} className="h-8 w-8 rounded-md object-contain" />
            <span className="lp-serif text-2xl">{tx("DateRoom")}</span>
          </Link>
          <nav aria-label={t("app.nav")} className="lp-nav-links">
            {TABS.filter((item) => item.id !== "profile").map((item) => (
              <Link key={item.id} to={item.to} aria-current={tab === item.id ? "page" : undefined} className="relative px-1">
                {t(item.label)}
                {tab === item.id && <span className="evening-light" aria-hidden />}
              </Link>
            ))}
          </nav>
          <Link
            to="/profile"
            aria-current={tab === "profile" ? "page" : undefined}
            aria-label={t("home.profile")}
            className="relative flex min-h-11 items-center gap-2.5 px-1"
          >
            <span className="hidden max-w-[10rem] truncate lg:block">{name}</span>
            <span className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-primary text-sm font-semibold text-primary-foreground">
              <UserAvatarImg
                src={me?.photo_url}
                alt=""
                className="h-full w-full object-cover"
                fallback={<span><FaceMark name={me?.display_name || me?.email || null} /></span>}
              />
            </span>
            {tab === "profile" && <span className="evening-light hidden lg:block" aria-hidden />}
          </Link>
        </div>
      </header>

      <nav
        aria-label={t("app.nav")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-primary/30 bg-[#220b0c] pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto flex max-w-md">
          {TABS.map((item) => (
            <li key={item.id} className="flex-1">
              <Link
                to={item.to}
                aria-current={tab === item.id ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1 text-[13px] transition-colors",
                  tab === item.id ? "text-primary" : "text-muted-foreground",
                )}
              >
                <item.icon className="h-5 w-5" aria-hidden />
                {t(item.label)}
                {tab === item.id && <span className="evening-light mx-5" aria-hidden />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
