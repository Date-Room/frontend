import { User, UserPlus } from "lucide-react";
import { ShimmerSkeleton } from "@/components/ui/skeleton";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import { initialOf } from "@/lib/people";
import { cn } from "@/lib/utils";

/**
 * A squad room's avatar: a huddle of faces with a +N overflow, rather than
 * the two overlapping circles a date gets. Two circles literally say "a
 * room for two", which is the one thing a squad isn't.
 */
export function SquadAvatar({ faces }: { faces: { name: string; photo: string | null }[] }) {
  const shown = faces.slice(0, 3);
  // Counted from who has actually joined, never from seats — "+3" on an
  // empty room would be claiming people who aren't there.
  const hidden = faces.length - shown.length;
  const initial = (n: string | undefined) => initialOf(n);
  return (
    <div className="relative h-12 w-[68px] shrink-0">
      {[0, 1].map((i) => (
        <DuoCircle
          key={i}
          photo={shown[i]?.photo ?? null}
          initial={initial(shown[i]?.name)}
          awaitingJoin={!shown[i]}
          className={cn("absolute top-0 h-7 w-7", i === 0 ? "start-1" : "start-9")}
        />
      ))}
      {hidden > 0 ? (
        <span className="absolute start-5 top-5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-secondary text-[11px] font-bold text-primary">
          +{hidden}
        </span>
      ) : (
        <DuoCircle
          photo={shown[2]?.photo ?? null}
          initial={initial(shown[2]?.name)}
          awaitingJoin={!shown[2]}
          className="absolute start-5 top-5 h-7 w-7"
        />
      )}
    </div>
  );
}

/**
 * Always two overlapping circles, so every date reads as two seats. Self goes
 * behind, partner in front; an empty partner seat shows a person-plus.
 */
export function DuoAvatar({
  meName,
  mePhoto,
  partnerName,
  partnerPhoto,
}: {
  meName: string;
  mePhoto: string | null;
  partnerName: string;
  partnerPhoto: string | null;
}) {
  const partnerEmpty = !partnerName && !partnerPhoto;
  return (
    <div className="relative h-12 w-[68px] shrink-0">
      {/* Self — behind, left edge. */}
      <DuoCircle
        photo={mePhoto}
        initial={initialOf(meName)}
        className="absolute start-0 top-1"
      />
      {/* Partner — in front, right edge. */}
      <DuoCircle
        photo={partnerPhoto}
        initial={initialOf(partnerName)}
        awaitingJoin={partnerEmpty}
        className="absolute start-[30px] top-1"
      />
    </div>
  );
}

function DuoCircle({
  photo,
  initial,
  awaitingJoin,
  className,
}: {
  photo: string | null;
  initial: string | null | undefined;
  awaitingJoin?: boolean;
  className?: string;
}) {
  const placeholder = (
    <div
      className={cn(
        "flex h-9 w-9 items-center justify-center rounded-full ring-2 ring-background",
        awaitingJoin ? "bg-secondary" : "bg-primary",
        className,
      )}
    >
      {awaitingJoin ? (
        <UserPlus className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
      ) : initial && initial !== "·" ? (
        <span className="text-[13px] font-semibold text-primary-foreground">{initial}</span>
      ) : (
        <User className="h-4 w-4 text-primary-foreground" strokeWidth={1.5} />
      )}
    </div>
  );
  if (!photo) return placeholder;
  return (
    <div
      className={cn(
        "h-9 w-9 overflow-hidden rounded-full ring-2 ring-background",
        className,
      )}
    >
      <UserAvatarImg
        src={photo}
        fallback={placeholder}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export function RoomsSkeletonList() {
  return (
    <ul className="grid gap-2.5 lg:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <li
          key={i}
          className="surface-tile elev-tile flex items-center gap-3 rounded-2xl border border-hairline px-3.5 py-3.5"
        >
          <div className="relative h-12 w-[68px] shrink-0">
            <ShimmerSkeleton circle={36} className="absolute start-0 top-1 ring-2 ring-background" />
            <ShimmerSkeleton circle={36} className="absolute start-[30px] top-1 ring-2 ring-background" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <ShimmerSkeleton width={140} height={12} />
              <ShimmerSkeleton width={90} height={10} />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-2">
              <ShimmerSkeleton width={60} height={10} />
              <ShimmerSkeleton width={36} height={10} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
