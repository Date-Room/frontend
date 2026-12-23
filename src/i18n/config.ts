import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { applyDocumentLocale, getStoredLocale } from "@/lib/locale";
import en from "./locales/en.json";
import fr from "./locales/fr.json";
import ar from "./locales/ar.json";
import arMa from "./locales/ar-MA.json";
import enUi from "./ui/en.json";

const stored = getStoredLocale();
applyDocumentLocale(stored);

// Everything keyed by its English text (see tx.tsx). Each language is its own
// download, fetched only by people who use it.
const uiFiles: Record<string, () => Promise<{ default: Record<string, string> }>> = {
  fr: () => import("./ui/fr.json"),
  ar: () => import("./ui/ar.json"),
  "ar-MA": () => import("./ui/ar-MA.json"),
};

/** Settles once the stored language is ready, so the first paint is translated. */
export const i18nReady = i18n
  .use({
    type: "backend" as const,
    init() {},
    read(lng: string, ns: string, done: (err: Error | null, data: Record<string, string> | false) => void) {
      const file = ns === "ui" ? uiFiles[lng] : undefined;
      if (!file) return done(null, {});
      file().then(
        (m) => done(null, m.default),
        // English is better than a blank page when a language can't load.
        (e: Error) => done(e, false),
      );
    },
  })
  .use(initReactI18next)
  .init({
  resources: {
    en: { translation: en, ui: enUi },
    fr: { translation: fr },
    ar: { translation: ar },
    "ar-MA": { translation: arMa },
  },
  partialBundledLanguages: true,
  ns: ["translation", "ui"],
  defaultNS: "translation",
  lng: stored,
  fallbackLng: {
    "ar-MA": ["ar", "en"],
    default: ["en"],
  },
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

i18n.on("languageChanged", (lng) => {
  applyDocumentLocale(lng as "en" | "fr" | "ar" | "ar-MA");
});

export default i18n;
