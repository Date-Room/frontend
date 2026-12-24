import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

/** With only a room or two, the space below them offers the next evening. */
export function NextSteps() {
  const { t } = useTranslation();
  const steps = [
    { to: "/create", title: t("app.rooms.dateTitle"), text: t("app.rooms.dateText") },
    { to: "/join", title: t("app.rooms.join"), text: t("app.rooms.joinText") },
  ];
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {steps.map((step) => (
        <li key={step.to}>
          <Link
            to={step.to}
            className="editorial-card focus-ring group flex h-full items-center justify-between gap-5 p-6 transition-colors hover:border-primary/60"
          >
            <span>
              <span className="lp-serif block text-xl text-cream">{step.title}</span>
              <span className="mt-1 block text-[15px] text-muted-foreground">{step.text}</span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** No rooms at all: the table is set, and there are two ways to sit down. */
export function RoomsEmptyState({ squad }: { squad?: "beta" | "live" }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <section className="editorial-card continue-card">
        <div className="flex flex-col items-start justify-center gap-6 p-6 sm:p-8">
          <div>
            <h2 className="lp-serif text-3xl font-medium text-cream sm:text-4xl">{t("app.rooms.emptyTitle")}</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">{t("app.rooms.emptyText")}</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            <Link to="/create" className="lp-btn">{t("app.rooms.create")}</Link>
            <Link to="/join" className="lp-btn-line">{t("app.rooms.join")}</Link>
          </div>
        </div>
        <img src="/landing/table.webp" alt="" />
      </section>
      {squad && (
        <section className="editorial-card flex flex-wrap items-center justify-between gap-5 p-6">
          <div className="max-w-xl">
            <h2 className="lp-serif text-xl text-cream">{t(squad === "live" ? "app.rooms.squadLiveTitle" : "app.rooms.squadBetaTitle")}</h2>
            <p className="mt-1 text-[15px] text-muted-foreground">{t(squad === "live" ? "app.rooms.squadLiveText" : "app.rooms.squadBetaText")}</p>
          </div>
          <Link to="/squad/new" className="lp-btn-line">{t(squad === "live" ? "app.rooms.openSquad" : "app.rooms.squadEnter")}</Link>
        </section>
      )}
    </div>
  );
}
