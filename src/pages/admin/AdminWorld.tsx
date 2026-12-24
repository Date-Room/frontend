/** Where people are, and where it is evening: the world map with every country. */
import { useState } from "react";
import { PageHeader } from "@/components/admin/AdminUI";
import { WorldPanel } from "@/components/admin/world/WorldPanel";

export default function AdminWorld() {
  const [includeTeam, setIncludeTeam] = useState(false);
  return (
    <div className="space-y-6">
      <PageHeader
        title="World"
        actions={
          <label className="flex min-h-8 items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" className="accent-primary" checked={includeTeam} onChange={(e) => setIncludeTeam(e.target.checked)} />
            Include team
          </label>
        }
      >
        One light for each country, brighter where there are more people.
      </PageHeader>
      <WorldPanel full includeTeam={includeTeam} />
      <p className="max-w-3xl text-xs text-muted-foreground">
        Countries only, never cities or addresses. A country comes from the app store, else where they signed up, else
        their last visit, else their profile, so a VPN can make it wrong. IP geolocation by{" "}
        <a href="https://db-ip.com" target="_blank" rel="noreferrer" className="underline hover:text-cream">DB-IP</a>.
      </p>
    </div>
  );
}
