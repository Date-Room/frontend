import { api } from "@/lib/api";

/** What the backend thinks a link or title is. The shelf folds film/tv into "watch". */
export type PreviewKind = "book" | "film" | "tv" | "music" | "link";

export type LinkPreview = {
  title: string;
  author?: string | null;
  is_book: boolean;
  site_name?: string | null;
  /** https cover / artwork URL. */
  image?: string | null;
  kind?: PreviewKind;
};

/** One match for a typed title, from `/v1/link-preview/search`. */
export type TitleCandidate = {
  title: string;
  author?: string | null;
  image?: string | null;
  kind: PreviewKind;
  year?: number | null;
};

export function isHttpUrl(raw: string): boolean {
  return /^https?:\/\//i.test(raw.trim());
}

export function isBookUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return (
      host.includes("amazon.") ||
      host === "amzn.to" ||
      host.includes("goodreads.com") ||
      host.includes("bookshop.org") ||
      host.includes("barnesandnoble.com") ||
      host.includes("audible.com") ||
      host.includes("libro.fm") ||
      host.includes("books.google.")
    );
  } catch {
    return false;
  }
}

export async function fetchLinkPreview(url: string): Promise<LinkPreview | null> {
  try {
    return await api.get<LinkPreview>(
      `/v1/link-preview?url=${encodeURIComponent(url.trim())}`,
    );
  } catch {
    return null;
  }
}

/** Covers for a typed title. Empty on any failure — the user can still add it as typed. */
export async function searchTitles(q: string): Promise<TitleCandidate[]> {
  try {
    const res = await api.get<{ results: TitleCandidate[] }>(
      `/v1/link-preview/search?q=${encodeURIComponent(q.trim())}`,
    );
    return Array.isArray(res?.results) ? res.results : [];
  } catch {
    return [];
  }
}

export function fallbackLinkTitle(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
