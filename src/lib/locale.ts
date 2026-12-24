/** Supported UI locales. `ar-MA` uses Moroccan Darija copy where provided. */
export type AppLocale = "en" | "fr" | "ar" | "ar-MA";

export const LOCALE_STORAGE_KEY = "dr.locale";

export const APP_LOCALES: {
  code: AppLocale;
  /** English label for the picker */
  label: string;
  /** Native label shown in the picker */
  nativeLabel: string;
  rtl: boolean;
}[] = [
  { code: "en", label: "English", nativeLabel: "English", rtl: false },
  { code: "fr", label: "French", nativeLabel: "Français", rtl: false },
  { code: "ar", label: "Arabic", nativeLabel: "العربية", rtl: true },
  { code: "ar-MA", label: "Darija (Morocco)", nativeLabel: "الدارجة", rtl: true },
];

export function isRtlLocale(locale: string): boolean {
  return locale === "ar" || locale === "ar-MA" || locale.startsWith("ar");
}

/** Pure enough to test: the first language the reader asks for that we have. */
export function browserLocale(wanted: readonly string[] = typeof navigator === "undefined" ? [] : (navigator.languages ?? [])): AppLocale {
  for (const tag of wanted) {
    if (/^ar-MA$/i.test(tag)) return "ar-MA";
    const base = tag.slice(0, 2).toLowerCase();
    if (base === "en" || base === "fr" || base === "ar") return base;
  }
  return "en";
}

/** The language someone chose, else their browser's. */
export function getStoredLocale(): AppLocale {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw && APP_LOCALES.some((l) => l.code === raw)) return raw as AppLocale;
  } catch {
    /* ignore */
  }
  return browserLocale();
}

export function setStoredLocale(locale: AppLocale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
}

export function applyDocumentLocale(locale: AppLocale): void {
  const lang = locale === "ar-MA" ? "ar-MA" : locale;
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtlLocale(locale) ? "rtl" : "ltr";
  if (isRtlLocale(locale)) loadArabicFonts();
}

/** Arabic faces to sit beside DM Sans and Playfair Display. Only readers of
 *  Arabic or Darija download them. */
function loadArabicFonts(): void {
  if (document.getElementById("arabic-fonts")) return;
  const link = document.createElement("link");
  link.id = "arabic-fonts";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap";
  document.head.appendChild(link);
}
