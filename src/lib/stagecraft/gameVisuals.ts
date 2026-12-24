/** Hero art + choice atmospheres for in-game UI (dock tiles reused as mood backdrops). */

export const GAME_HERO_IMAGES: Record<string, string> = {
  this_or_that: "/dock-tiles/this-or-that-hero.webp",
  "2_truths": "/dock-tiles/2-truths-hero.webp",
  truth_or_dare: "/dock-tiles/truth-or-dare-hero.webp",
  one_has_to_go: "/dock-tiles/one-has-to-go-hero.webp",
  pick_a_door: "/dock-tiles/pick-a-door-hero.webp",
  rank_it: "/dock-tiles/rank-it-hero.webp",
  guacamole: "/dock-tiles/guacamole-hero.webp",
  questions: "/dock-tiles/questions-hero.webp",
  the_36: "/dock-tiles/the-36-hero.webp",
};

export type ChoiceTheme = {
  gradient: string;
  glow: string;
};

/** What a table by candlelight has on it: wine, brass, plum, olive, copper.
 *  They used to be picked per label, in screen blues and teals that belonged
 *  to another app. Neighbours in this list are easy to tell apart. */
const CHOICE_THEMES: ChoiceTheme[] = [
  { gradient: "linear-gradient(165deg, #2a0c10 0%, #6d1f28 55%, #96383a 100%)", glow: "rgba(196, 84, 80, 0.45)" },
  { gradient: "linear-gradient(165deg, #2a1708 0%, #744213 55%, #b0722a 100%)", glow: "rgba(224, 160, 82, 0.45)" },
  { gradient: "linear-gradient(165deg, #1f0d1c 0%, #55264b 55%, #81436c 100%)", glow: "rgba(178, 104, 154, 0.42)" },
  { gradient: "linear-gradient(165deg, #171a0b 0%, #43481e 55%, #6f7138 100%)", glow: "rgba(164, 166, 92, 0.42)" },
  { gradient: "linear-gradient(165deg, #24100a 0%, #7a3420 55%, #a95638 100%)", glow: "rgba(216, 122, 84, 0.45)" },
];

function hashLabel(label: string): number {
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function getGameHero(activityId: string): string | undefined {
  return GAME_HERO_IMAGES[activityId];
}

/** By position on the table, or by its name where there is no position. */
export function getChoiceTheme(key: number | string): ChoiceTheme {
  const i = typeof key === "number" ? key : hashLabel(key);
  return CHOICE_THEMES[Math.abs(i) % CHOICE_THEMES.length];
}
