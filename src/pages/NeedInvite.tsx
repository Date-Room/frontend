import { tx, txRich, useLang } from "@/i18n/tx";
import { Link } from "react-router-dom";
import { Shield, Lock, ArrowRight, MessageSquare } from "lucide-react";
import { BRAND_NAME } from "@/lib/constants";
import { PageShell } from "@/components/PageShell";
import { authClient } from "@/lib/authClient";
import { useEffect, useState } from "react";

export default function NeedInvite() {
  useLang();
  const [hasSession, setHasSession] = useState(authClient.getSession() != null);

  useEffect(() => {
    return authClient.onAuthStateChange((s) => setHasSession(s != null));
  }, []);

  return (
    <PageShell className="flex items-center justify-center px-6 py-16 overflow-hidden">
      <div className="max-w-md w-full relative z-10 text-center animate-scale-in">
        <Lock className="mx-auto mb-6 h-8 w-8 text-primary" aria-hidden />

        <h1 className="font-serif font-medium text-cream text-3xl sm:text-4xl mb-4">
          {tx("A private space")}
        </h1>

        <p className="text-muted-foreground text-sm leading-relaxed mb-10 max-w-xs mx-auto">
          {tx("{{BRAND_NAME}} rooms are personal and secure. To join this date, you'll need the unique invitation link from your partner.", { BRAND_NAME })}
        </p>

        <div className="space-y-4">
          <div className="editorial-card p-5 text-start">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h2 className="text-cream text-sm font-medium mb-1">{tx("Check your messages")}</h2>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {txRich("Look for an invitation link starting with <s>/i/...</s> shared by your host.", { s: (c) => <code className="text-primary/80 italic">{c}</code> })}
                </p>
              </div>
            </div>
          </div>

          {hasSession ? (
            <Link
              to="/home"
              className="btn-primary focus-ring flex w-full items-center justify-center gap-2 py-4 group"
            >
              {tx("Go to my dashboard")}{" "} <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
          ) : (
            <Link
              to="/"
              className="btn-primary focus-ring flex w-full items-center justify-center gap-2 py-4 group"
            >
              {tx("Go to homepage")}{" "} <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
          )}
        </div>

        <div className="mt-12 pt-8 border-t border-white/5 flex items-center justify-center gap-6">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Shield className="w-3 h-3" /> {" "}{tx("Encrypted")}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Lock className="w-3 h-3" /> {" "}{tx("Private")}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
