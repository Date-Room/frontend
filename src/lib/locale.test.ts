import { afterEach, describe, expect, it } from "vitest";
import { browserLocale, getStoredLocale, setStoredLocale } from "./locale";

afterEach(() => localStorage.clear());

describe("the language someone starts in", () => {
  it("is the first of theirs that we have", () => {
    expect(browserLocale(["fr-CA", "en"])).toBe("fr");
    expect(browserLocale(["ar-MA", "fr"])).toBe("ar-MA");
    expect(browserLocale(["ar-EG"])).toBe("ar");
    expect(browserLocale(["sw-KE", "en-KE"])).toBe("en");
    expect(browserLocale(["de"])).toBe("en");
    expect(browserLocale([])).toBe("en");
  });
  it("is always the one they chose, once they choose", () => {
    setStoredLocale("ar");
    expect(getStoredLocale()).toBe("ar");
  });
});
