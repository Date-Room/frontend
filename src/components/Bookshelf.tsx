import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Film,
  Link2,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/EmptyState";
import { FaceMark } from "@/components/FaceMark";
import { UserAvatarImg } from "@/components/UserAvatarImg";
import { useRoomSession } from "@/context/RoomSessionContext";
import { useActivitySession } from "@/hooks/useActivitySession";
import { ApiError } from "@/lib/api";
import {
  enrichItem,
  findPartnerId,
  heuristicFromUrl,
  isFinished,
  nextProgress,
  progressFor,
  shelfKind,
  shelfPeople,
  shelfPerson,
  withProgress,
} from "@/lib/bookshelf";
import {
  parseFridge,
  pickVisionGradient,
  type FridgeItem,
  type FridgeItemKind,
  type FridgeState,
  type ShelfProgress,
} from "@/lib/roomWalls";
import {
  fetchLinkPreview,
  isHttpUrl,
  searchTitles,
  type TitleCandidate,
} from "@/lib/linkPreview";
import { cn } from "@/lib/utils";

const SEARCH_DEBOUNCE_MS = 350;

function kindIcon(kind: FridgeItemKind) {
  return kind === "link" ? Link2 : kind === "watch" ? Film : BookOpen;
}

/** The cover, or a gradient spine with the title on it when there is none. */
function Cover({
  image,
  title,
  kind,
  seed,
  className,
}: {
  image?: string | null;
  title: string;
  kind: FridgeItemKind;
  seed: string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const Icon = kindIcon(kind);
  if (image && !broken) {
    return (
      <img
        src={image}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        data-testid="shelf-cover-image"
        className={cn("aspect-[2/3] w-full rounded-xl object-cover shadow-md", className)}
      />
    );
  }
  return (
    <div
      data-testid="shelf-cover-placeholder"
      className={cn(
        "flex aspect-[2/3] w-full flex-col justify-between rounded-xl bg-gradient-to-br p-3 shadow-md",
        pickVisionGradient(seed),
        className,
      )}
      aria-hidden
    >
      <Icon className="h-4 w-4 text-cream/70" />
      <span className="line-clamp-4 font-serif text-[15px] leading-snug text-cream">{title}</span>
    </div>
  );
}

type Person = { id: string; name: string | null; photoUrl: string | null; isMe: boolean };

/** One face in an item's status row: ringed by where they are, ticked when done. */
function ProgressFace({
  person,
  progress,
  label,
  onCycle,
  size = "sm",
}: {
  person: Person;
  progress: ShelfProgress;
  label: string;
  onCycle?: () => void;
  size?: "sm" | "md";
}) {
  const dim = size === "md" ? "h-9 w-9 text-label" : "h-7 w-7 text-[11px]";
  const face = (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-cream ring-2",
        dim,
        progress === "done"
          ? "ring-primary"
          : progress === "in_progress"
            ? "ring-primary/45"
            : "ring-white/15 opacity-70",
      )}
    >
      <UserAvatarImg
        src={person.photoUrl}
        className="h-full w-full rounded-full object-cover"
        fallback={<FaceMark name={person.name} />}
      />
      {progress === "done" && (
        <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="h-2.5 w-2.5" strokeWidth={3} />
        </span>
      )}
      {progress === "in_progress" && (
        <span className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-background bg-primary/70" />
      )}
    </span>
  );
  if (!onCycle) {
    return (
      <span role="img" aria-label={label} title={label} data-progress={progress}>
        {face}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onCycle();
      }}
      aria-label={label}
      title={label}
      data-progress={progress}
      className="focus-ring rounded-full transition hover:scale-105"
    >
      {face}
    </button>
  );
}

function StatusRow({
  item,
  people,
  canEdit,
  onCycle,
  size,
}: {
  item: FridgeItem;
  people: Person[];
  canEdit: boolean;
  onCycle: (item: FridgeItem) => void;
  size?: "sm" | "md";
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1.5">
      {people.map((person) => {
        const progress = progressFor(item, person.id);
        const who = person.isMe ? t("bookshelf.you") : person.name || t("bookshelf.partner");
        const status = t(`bookshelf.progress.${progress}`);
        const editable = person.isMe && canEdit;
        return (
          <ProgressFace
            key={person.id}
            person={person}
            progress={progress}
            size={size}
            label={
              editable
                ? t("bookshelf.yourStatusTap", { status })
                : t("bookshelf.statusOf", { name: who, status })
            }
            onCycle={editable ? () => onCycle(item) : undefined}
          />
        );
      })}
    </div>
  );
}

function ShelfCard({
  item,
  people,
  selected,
  fromPartner,
  canEdit,
  onSelect,
  onCycle,
}: {
  item: FridgeItem;
  people: Person[];
  selected: boolean;
  fromPartner: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onCycle: (item: FridgeItem) => void;
}) {
  const { t } = useTranslation();
  return (
    <div data-testid="shelf-card" className="flex min-w-0 flex-col gap-2">
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(
          "focus-ring relative rounded-xl text-left transition",
          selected ? "ring-2 ring-primary/60 ring-offset-2 ring-offset-background" : "hover:-translate-y-0.5",
        )}
      >
        <Cover image={item.image} title={item.title} kind={item.kind} seed={item.id} />
        {fromPartner && (
          <span
            className="absolute right-2 top-2 h-2 w-2 rounded-full bg-fill shadow"
            aria-label={t("bookshelf.fromPartnerDot")}
          />
        )}
        <span className="mt-2 block truncate text-body text-cream">{item.title}</span>
        {(item.author || item.note) && (
          <span className="block truncate text-label text-muted-foreground">
            {item.author || item.note}
          </span>
        )}
      </button>
      <StatusRow item={item} people={people} canEdit={canEdit} onCycle={onCycle} />
    </div>
  );
}

function ItemDetail({
  item,
  people,
  fromPartner,
  canEdit,
  onClose,
  onCycle,
}: {
  item: FridgeItem;
  people: Person[];
  fromPartner: boolean;
  canEdit: boolean;
  onClose: () => void;
  onCycle: (item: FridgeItem) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <Cover
            image={item.image}
            title={item.title}
            kind={item.kind}
            seed={item.id}
            className="w-16 shrink-0 rounded-lg"
          />
          <div className="min-w-0">
            <p className="font-semibold leading-snug text-cream">{item.title}</p>
            {item.author && <p className="mt-0.5 text-body text-muted-foreground">{item.author}</p>}
            {item.note && <p className="mt-2 text-body text-cream/80">&ldquo;{item.note}&rdquo;</p>}
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block max-w-full truncate text-label text-primary hover:underline"
              >
                {t("bookshelf.openLink")}
              </a>
            )}
            <p className="mt-3 text-label uppercase tracking-[0.16em] text-muted-foreground/70">
              {fromPartner ? t("bookshelf.fromThem") : t("bookshelf.fromYou")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("bookshelf.close")}
          className="shrink-0 rounded-full p-1 text-muted-foreground transition hover:bg-white/5 hover:text-cream"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-4 flex flex-col gap-2">
        {people.map((person) => {
          const progress = progressFor(item, person.id);
          return (
            <div key={person.id} className="flex items-center justify-between gap-3 text-body">
              <span className="text-cream/90">
                {person.isMe ? t("bookshelf.you") : person.name || t("bookshelf.partner")}
              </span>
              <span className="text-muted-foreground">{t(`bookshelf.progress.${progress}`)}</span>
            </div>
          );
        })}
        <div className="pt-1">
          <StatusRow item={item} people={people} canEdit={canEdit} onCycle={onCycle} size="md" />
        </div>
      </div>
    </div>
  );
}

/** Search results for a typed title: tap a cover to add it. */
function CoverPicker({
  results,
  onPick,
  disabled,
}: {
  results: TitleCandidate[];
  onPick: (c: TitleCandidate) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
      {results.map((c, i) => (
        <button
          key={`${c.kind}-${c.title}-${i}`}
          type="button"
          disabled={disabled}
          onClick={() => onPick(c)}
          className="focus-ring min-w-0 rounded-xl text-left transition hover:-translate-y-0.5 disabled:opacity-50"
        >
          <Cover image={c.image} title={c.title} kind={shelfKind(c.kind)} seed={c.title} />
          <span className="mt-1.5 block truncate text-label text-cream">{c.title}</span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {[t(`bookshelf.kind.${c.kind}`), c.author, c.year].filter(Boolean).join(" · ")}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Shared bookshelf: covers for books, links and things to watch. */
export function Bookshelf() {
  const { t } = useTranslation();
  const room = useRoomSession();
  const { session, state: durable, ready } = useActivitySession("fridge");

  const fridge = useMemo(() => parseFridge(durable), [durable]);
  // The newest items we know of, including ones just saved, so a preview
  // that lands a second later merges into the shelf as it is now.
  const itemsRef = useRef<FridgeItem[]>(fridge.items);
  useEffect(() => {
    itemsRef.current = fridge.items;
  }, [fridge.items]);

  const [input, setInput] = useState("");
  const [view, setView] = useState<"todo" | "done">("todo");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [results, setResults] = useState<TitleCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchedFor, setSearchedFor] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const partnerId = useMemo(
    () => findPartnerId(room.senderId, fridge.items, room.presence),
    [room.senderId, fridge.items, room.presence],
  );
  const people: Person[] = useMemo(
    () =>
      shelfPeople(room.senderId, partnerId).map((id) => ({
        id,
        isMe: id === room.senderId,
        ...(id === room.senderId
          ? { name: room.displayName, photoUrl: room.photoUrl ?? null }
          : shelfPerson(id, fridge.items, room.presence)),
      })),
    [room.senderId, room.displayName, room.photoUrl, partnerId, fridge.items, room.presence],
  );

  // Typed titles search as you type; links don't.
  const query = input.trim();
  const isLink = isHttpUrl(query);
  useEffect(() => {
    if (!adding || isLink || query.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchedFor("");
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void searchTitles(query).then((found) => {
        if (cancelled) return;
        setResults(found);
        setSearchedFor(query);
        setSearching(false);
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [adding, isLink, query]);

  const focusAdd = () => {
    setView("todo");
    setSelectedId(null);
    setAdding(true);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const closeAdd = () => {
    setAdding(false);
    setInput("");
    setResults([]);
  };

  async function persist(items: FridgeItem[], quiet = false) {
    if (!session) {
      if (!quiet) toast.error(t("bookshelf.stillConnecting"));
      return false;
    }
    if (!quiet) setSaving(true);
    try {
      const next: FridgeState = { items };
      await session.persist(next as unknown as Record<string, unknown>, {
        event_type: "fridge_updated",
        payload: { item_count: items.length },
      });
      itemsRef.current = items;
      return true;
    } catch (e) {
      if (!quiet) toast.error(e instanceof ApiError ? e.message : t("bookshelf.saveFailed"));
      return false;
    } finally {
      if (!quiet) setSaving(false);
    }
  }

  function newItem(fields: Pick<FridgeItem, "kind" | "title"> & Partial<FridgeItem>): FridgeItem {
    return {
      id: crypto.randomUUID(),
      status: "todo",
      progress: Object.fromEntries(
        shelfPeople(room.senderId, partnerId).map((id) => [id, "not_started" as const]),
      ),
      added_by: room.senderId,
      added_by_name: room.displayName,
      read_by: [],
      hearts: 0,
      ...fields,
    };
  }

  async function addItem(item: FridgeItem) {
    const ok = await persist([...itemsRef.current, item]);
    if (!ok) return false;
    // Ping the partner's activity button (persist alone doesn't broadcast).
    void session?.sendEvent("added", {});
    closeAdd();
    toast.success(t("bookshelf.added", { title: item.title }));
    return true;
  }

  /** Paste → on the shelf now with a title from the URL; the cover follows. */
  async function addLink(url: string) {
    const guess = heuristicFromUrl(url);
    const item = newItem({ kind: guess.kind, title: guess.title, url });
    if (!(await addItem(item))) return;
    const preview = await fetchLinkPreview(url);
    if (!preview?.title) return;
    const current = itemsRef.current;
    const target = current.find((i) => i.id === item.id);
    if (!target) return; // removed meanwhile
    await persist(
      current.map((i) => (i.id === item.id ? enrichItem(i, preview) : i)),
      true,
    );
  }

  function addTyped(title: string) {
    void addItem(newItem({ kind: "book", title }));
  }

  function addPicked(c: TitleCandidate) {
    void addItem(
      newItem({
        kind: shelfKind(c.kind),
        title: c.title,
        author: c.author ?? undefined,
        image: c.image ?? undefined,
      }),
    );
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!query || saving || !session) return;
    if (isLink) void addLink(query);
    else addTyped(query);
  }

  async function cycle(item: FridgeItem) {
    const latest = itemsRef.current.find((i) => i.id === item.id) ?? item;
    const next = nextProgress(progressFor(latest, room.senderId));
    await persist(
      itemsRef.current.map((i) =>
        i.id === item.id ? withProgress(i, room.senderId, partnerId, next) : i,
      ),
    );
  }

  const todo = fridge.items.filter((i) => !isFinished(i, room.senderId, partnerId));
  const done = fridge.items.filter((i) => isFinished(i, room.senderId, partnerId));
  const visible = view === "todo" ? todo : done;
  const selected = visible.find((i) => i.id === selectedId) ?? null;

  if (!ready) {
    return (
      <div className="wall-surface flex flex-1 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden />
      </div>
    );
  }

  // ── Add screen: one box, paste a link or type a title ──
  if (adding && room.canPersist) {
    const noMatches = !isLink && !searching && searchedFor === query && query.length >= 2 && results.length === 0;
    return (
      <div className="flex h-full flex-col gap-5 overflow-y-auto p-5 sm:p-6">
        <div className="relative flex items-center justify-center">
          <button
            type="button"
            onClick={closeAdd}
            className="absolute left-0 inline-flex items-center gap-1.5 text-body text-primary transition hover:opacity-80 rtl:left-auto rtl:right-0"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {t("bookshelf.back")}
          </button>
          <p className="text-body font-semibold text-cream">{t("bookshelf.addTitle")}</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-2">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t("bookshelf.inputPlaceholder")}
            aria-label={t("bookshelf.inputPlaceholder")}
            enterKeyHint={isLink ? "go" : "search"}
            className="focus-ring w-full rounded-xl border border-white/10 bg-secondary/60 px-4 py-2.5 text-body text-cream placeholder:text-muted-foreground/60"
          />
          <p className="px-1 text-label text-muted-foreground">{t("bookshelf.inputHint")}</p>
        </form>

        {isLink ? (
          <button
            type="button"
            onClick={() => void addLink(query)}
            disabled={saving || !session}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-body font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("bookshelf.add")}
          </button>
        ) : query.length >= 2 ? (
          <div className="flex flex-col gap-4">
            {searching && (
              <p className="flex items-center gap-2 text-label text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                {t("bookshelf.searching")}
              </p>
            )}
            {noMatches && <p className="text-label text-muted-foreground">{t("bookshelf.noMatches")}</p>}
            {results.length > 0 && (
              <CoverPicker results={results} onPick={addPicked} disabled={saving || !session} />
            )}
            <button
              type="button"
              onClick={() => addTyped(query)}
              disabled={saving || !session}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/15 py-2.5 text-body text-cream transition hover:bg-white/5 disabled:opacity-40"
            >
              {t("bookshelf.addAsTyped", { title: query })}
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-5 sm:p-6">
      {/* Tabs + add */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08]">
        <div className="flex gap-6">
          <button
            type="button"
            onClick={() => {
              setView("todo");
              setSelectedId(null);
            }}
            className={cn(
              "border-b-2 pb-2 text-body transition",
              view === "todo" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-cream",
            )}
          >
            {t("bookshelf.toReadTab", { count: todo.length })}
          </button>
          <button
            type="button"
            onClick={() => {
              setView("done");
              setSelectedId(null);
            }}
            className={cn(
              "border-b-2 pb-2 text-body transition",
              view === "done" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-cream",
            )}
          >
            {t("bookshelf.finishedTab", { count: done.length })}
          </button>
        </div>
        {room.canPersist && (
          <button
            type="button"
            onClick={focusAdd}
            aria-label={t("bookshelf.add")}
            className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary-foreground transition hover:opacity-90"
            style={{ backgroundColor: "var(--room-accent)" }}
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </div>

      {selected && (
        <ItemDetail
          item={selected}
          people={people}
          fromPartner={!!selected.added_by && selected.added_by !== room.senderId}
          canEdit={room.canPersist}
          onClose={() => setSelectedId(null)}
          onCycle={(i) => void cycle(i)}
        />
      )}

      {visible.length === 0 ? (
        <EmptyState
          variant="bookshelf"
          title={t("room.bookshelf")}
          subtitle={view === "done" ? t("bookshelf.nothingFinished") : undefined}
          onAdd={room.canPersist && view === "todo" ? focusAdd : undefined}
          addLabel={t("bookshelf.add")}
        />
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 min-[420px]:grid-cols-3 sm:grid-cols-4">
          {visible.map((item) => (
            <ShelfCard
              key={item.id}
              item={item}
              people={people}
              selected={selectedId === item.id}
              fromPartner={!!item.added_by && item.added_by !== room.senderId}
              canEdit={room.canPersist}
              onSelect={() => setSelectedId(selectedId === item.id ? null : item.id)}
              onCycle={(i) => void cycle(i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
