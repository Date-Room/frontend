import { tx, useLang } from "@/i18n/tx";
import { Link } from "react-router-dom";
import { PageShell } from "@/components/PageShell";

export default function NotFound() {
  useLang();
  return (
    <PageShell className="flex items-center justify-center px-6 py-16">
      <main className="w-full max-w-lg space-y-6 text-center">
        <h1 className="lp-h2 text-4xl text-cream md:text-5xl">{tx("This room doesn't exist")}</h1>
        <p className="text-muted-foreground">{tx("The page has moved, or it was never here.")}</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link to="/home" className="lp-btn">
            {tx("Go to your rooms")}
          </Link>
          <Link to="/" className="lp-btn-line">
            {tx("Visit the homepage")}
          </Link>
        </div>
      </main>
    </PageShell>
  );
}
