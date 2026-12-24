import { tx, useLang } from "@/i18n/tx";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import * as Dialog from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";
import { LandingJoinMenu } from "@/components/LandingJoinMenu";
import { LandingLanguageMenu } from "@/components/LandingLanguageMenu";
import { DoorButton } from "./DoorButton";

/** In page order: link n leads to shot n + 1 (shot 0 is the hall). */
const SECTIONS = [
  ["#programme", "landing2.nav.room"],
  ["#dates", "landing2.footer.dates"],
  ["#chaperon", "landing2.nav.chaperon"],
  ["#pricing", "landing2.nav.pricing"],
];

/**
 * Bare on the hall wall at first, then a slim glass bar once you move. A line
 * of light slides along under the section you are in. `shot` comes from Evening.
 */
export function LandingHeader({ start, join, shot }: { start: string; join: string; shot: number }) {
  useLang();
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const lightRef = useRef<HTMLLIElement>(null);
  const active = shot >= 1 && shot <= SECTIONS.length ? shot - 1 : -1;

  useEffect(() => {
    const onScroll = () => setMoved(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    function place() {
      const light = lightRef.current;
      const link = listRef.current?.querySelectorAll("a")[active];
      if (!light) return;
      // Coming from the hall it fades in on the spot instead of sliding across.
      light.style.transitionProperty = light.style.opacity === "1" ? "" : "opacity";
      light.style.opacity = link ? "1" : "0";
      if (link) light.style.transform = `translateX(${link.offsetLeft}px) scaleX(${link.offsetWidth / 100})`;
    }
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [active, i18n.language]);

  return (
    <header className="lp-nav" data-moved={moved}>
      <nav aria-label={tx("Main")} className="lp-nav-row">
        <a href="#top" className="flex items-center gap-2.5">
          <img src="/dateroom-logo.png" alt="" width={32} height={32} className="h-8 w-8 rounded-md object-contain" />
          <span className="lp-serif text-2xl text-lpcream">{tx("DateRoom")}</span>
        </a>
        <ul ref={listRef} className="lp-nav-links">
          {SECTIONS.map(([href, key], i) => (
            <li key={href}><a href={href} aria-current={i === active ? "true" : undefined}>{t(key)}</a></li>
          ))}
          <li ref={lightRef} className="lp-nav-light" aria-hidden />
        </ul>
        <div className="flex items-center justify-end gap-5">
          <LandingLanguageMenu className="hidden lg:block" iconOnly />
          <LandingJoinMenu className="hidden xl:block" />
          <Link to={start} className="whitespace-nowrap py-3 transition-colors hover:text-lpcream">{t("landing2.nav.login")}</Link>
          <DoorButton to={start} className="lp-btn-small max-lg:!hidden">{t("landing2.nav.write")}</DoorButton>
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger aria-label={t("landing2.nav.menu")} className="-me-2.5 flex h-11 w-11 items-center justify-center text-lpcream lg:hidden">
              <Menu className="h-6 w-6" strokeWidth={1.5} />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Content className="lp-menu" aria-describedby={undefined}>
                <div className="flex items-center justify-between">
                  <Dialog.Title className="lp-serif text-2xl">{tx("DateRoom")}</Dialog.Title>
                  <Dialog.Close aria-label={t("landing2.nav.close")} className="-me-2.5 flex h-11 w-11 items-center justify-center">
                    <X className="h-6 w-6" strokeWidth={1.5} />
                  </Dialog.Close>
                </div>
                <ul className="lp-menu-links">
                  {SECTIONS.map(([href, key]) => (
                    <li key={href}><a href={href} onClick={() => setOpen(false)}>{t(key)}</a></li>
                  ))}
                  <li><Link to={join}>{t("landing2.nav.join")}</Link></li>
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <DoorButton to={start}>{t("landing2.nav.write")}</DoorButton>
                  <LandingLanguageMenu align="up" />
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      </nav>
    </header>
  );
}
