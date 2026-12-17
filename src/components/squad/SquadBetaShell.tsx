/**
 * Shared layout for Squad beta pages (/squad, /squad/new).
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { PageShell } from "@/components/PageShell";

const HOME_CLASS =
  "focus-ring inline-flex w-fit items-center gap-2 rounded-full border border-cream/20 bg-black/30 px-4 py-2 text-sm font-medium text-cream/85 backdrop-blur-sm transition-colors hover:border-cream/50 hover:bg-white/[0.07] hover:text-cream";

export function SquadBetaShell({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageShell orbs className="flex min-h-dvh flex-col overflow-x-hidden">
      <div className="mx-auto flex w-full max-w-[62rem] flex-1 flex-col px-5 pb-10 sm:px-8 sm:pb-12">
        <div className="shrink-0 pt-5 sm:pt-6">
          <Link to="/home" className={HOME_CLASS}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Home
          </Link>
        </div>

        <div className="pt-10 sm:pt-9 lg:pt-20">
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(26.5rem,32rem)] lg:gap-10">
            <header className="space-y-2.5 text-left">
              <p className="text-[10px] font-medium uppercase tracking-[0.32em] text-primary/90">
                Squad · Beta
              </p>
              <h1 className="font-serif text-[1.75rem] font-semibold leading-tight tracking-tight text-cream sm:text-[2rem] lg:whitespace-nowrap lg:text-[2.35rem]">
                {title}
              </h1>
              <p className="max-w-md text-sm font-light leading-relaxed text-muted-foreground sm:text-[0.95rem]">
                {description}
              </p>
            </header>
            <div className="min-w-0 w-full lg:w-[32rem] lg:justify-self-end">{children}</div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}