import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import i18n from "./config";
import { tx, txRich, uiLocale, useLang } from "./tx";
import fr from "./ui/fr.json";
import ar from "./ui/ar.json";
import arMa from "./ui/ar-MA.json";

afterEach(async () => { cleanup(); await i18n.changeLanguage("en"); });

function Rounds({ n }: { n: number }) {
  useLang();
  return <p>{tx("{{count}} rounds", { count: n })}</p>;
}

// `npm run check:languages` (part of lint) covers missing texts and translated
// text reaching shared data.
describe("the language files", () => {
  it("keeps every {{value}} and <tag> in place", () => {
    const bag = (s: string, r: RegExp) => [...new Set(s.match(r) ?? [])].sort().join();
    const wrong: string[] = [];
    for (const [lng, dict] of Object.entries({ fr, ar, "ar-MA": arMa } as Record<string, Record<string, string>>)) {
      for (const [k, v] of Object.entries(dict)) {
        const en = k.replace(/_(one|two|few|many)$/, "");
        const few = en !== k;
        const vars = (s: string) => bag(few ? s.split("{{count}}").join("") : s, /\{\{\w+\}\}/g);
        if (vars(en) !== vars(v) || bag(en, /<\/?\w+\/?>/g) !== bag(v, /<\/?\w+\/?>/g)) wrong.push(`${lng}: ${k}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("tx", () => {
  it("shows the English text by default, and when nothing is translated", async () => {
    expect(tx("Pick a Door")).toBe("Pick a Door");
    await i18n.changeLanguage("fr");
    expect(tx("Nobody ever wrote {{this}}", { this: "x" })).toBe("Nobody ever wrote x");
    expect(tx(undefined)).toBeUndefined();
  });
  it("counts the way each language counts", async () => {
    expect(tx("{{count}} rounds", { count: 1 })).toBe("1 round");
    await i18n.changeLanguage("ar");
    expect(new Set([1, 2, 5, 15].map((count) => tx("{{count}} rounds", { count }))).size).toBe(4);
  });
  it("redraws a component when the language changes", async () => {
    render(<Rounds n={3} />);
    expect(screen.getByText("3 rounds")).toBeTruthy();
    await act(async () => { await i18n.changeLanguage("fr"); });
    expect(screen.getByText("3 manches")).toBeTruthy();
    expect(document.documentElement.dir).toBe("ltr");
    await act(async () => { await i18n.changeLanguage("ar-MA"); });
    expect(document.documentElement.dir).toBe("rtl");
  });
  it("fills in values without reading them as markup", () => {
    render(<p>{txRich("Hello <b>{{name}}</b>, {{n}} left", { b: (c) => <strong>{c}</strong>, name: "<i>Sam</i> {{n}}", n: 2 })}</p>);
    expect(screen.getByText("<i>Sam</i> {{n}}").tagName).toBe("STRONG");
  });
  it("uses the app's language for dates, with digits 0-9", async () => {
    expect(uiLocale()).toBeUndefined();
    await i18n.changeLanguage("ar");
    expect(new Date(2026, 11, 23).toLocaleDateString(uiLocale(), { day: "numeric" })).toMatch(/23/);
  });
});
