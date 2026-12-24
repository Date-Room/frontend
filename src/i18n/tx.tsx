/**
 * Translation for everything users read.
 *
 * The English text is the key: `tx("Pick a door")`. French, Arabic and Darija
 * live in `src/i18n/ui/*.json`; anything missing there shows in English.
 *
 * - `tx(text, vars)` inside a component or function that runs while rendering.
 *   Put `useLang()` at the top of the component so it redraws when the
 *   language changes. `tx` is a plain import, so it never belongs in a
 *   dependency list and switching language never restarts an effect.
 * - `txMark(text)` for text in a constant outside a component. It returns the
 *   text unchanged; call `tx(...)` on it where it is shown.
 * - `txRich(text, parts)` when a sentence contains links or bold words.
 *
 * Saved and shared room data stays in English. Two people in one room can use
 * different languages, so translate only where text is shown.
 */
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import i18n from "./config";

export type TxVars = Record<string, string | number | null | undefined>;

const OPTS = { ns: "ui", keySeparator: false, nsSeparator: false } as const;

export function tx(text: string, vars?: TxVars): string;
export function tx(text: string | null | undefined, vars?: TxVars): string | undefined;
export function tx(text: string | null | undefined, vars?: TxVars): string | undefined {
  if (!text) return text ?? undefined;
  return i18n.t(text, { ...vars, ...OPTS }) as string;
}

/** Marks text for translation without translating it yet. */
export function txMark<T extends string>(text: T): T {
  return text;
}

/** Redraws the component when the language changes, and returns the language. */
export function useLang(): string {
  return useTranslation().i18n.language;
}

type Part = ReactNode | ((inside: ReactNode) => ReactNode);

/** `txRich("Read the <a>Terms</a>", { a: (c) => <Link to="/terms">{c}</Link> })` */
export function txRich(text: string, parts: Record<string, Part>): ReactNode {
  const { count } = parts as { count?: number };
  const raw = i18n.t(text, { ...OPTS, ...(typeof count === "number" ? { count } : {}), interpolation: { skipOnVariables: true }, skipInterpolation: true } as never) as unknown as string;
  let n = 0;
  const fill = (s: string): ReactNode[] =>
    s.split(/(\{\{\w+\}\})/).map((bit) => {
      const name = /^\{\{(\w+)\}\}$/.exec(bit)?.[1];
      return <Fragment key={n++}>{name ? (parts[name] as ReactNode) : bit}</Fragment>;
    });
  const out: ReactNode[] = [];
  let rest = raw;
  for (let m; (m = /<(\w+)>(.*?)<\/\1>|<(\w+)\/>/s.exec(rest)); ) {
    out.push(...fill(rest.slice(0, m.index)));
    const part = parts[m[1] ?? m[3]];
    out.push(<Fragment key={n++}>{typeof part === "function" ? part(m[1] ? fill(m[2]) : null) : (part as ReactNode)}</Fragment>);
    rest = rest.slice(m.index + m[0].length);
  }
  out.push(...fill(rest));
  return out;
}

/**
 * The locale for dates and amounts: the app's language, not the browser's.
 * English keeps the browser's region, so British dates stay British. Arabic
 * uses the digits 0-9, the same as the codes and prices around it.
 */
export function uiLocale(): string | undefined {
  const lng = i18n.language;
  return !lng || lng === "en" ? undefined : `${lng}-u-nu-latn`;
}
