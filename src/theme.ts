export const themeKey = "clear-skies.theme.v1";
export const themes = [
  {
    id: "sky",
    name: "Open sky",
    blurb: "Daylight blue, like a weather app. Default.",
  },
  {
    id: "bbc",
    name: "BBC daylight",
    blurb: "Stronger forecast blue and white cards.",
  },
  {
    id: "dusk",
    name: "Dusk sky",
    blurb: "Deeper evening blue, still a sky palette.",
  },
] as const;
export type ThemeId = (typeof themes)[number]["id"];

export function readTheme(): ThemeId {
  try {
    const value = localStorage.getItem(themeKey);
    if (value === "bbc" || value === "dusk" || value === "sky") return value;
  } catch {
    /* Private browsing can block storage. */
  }
  return "sky";
}

export function saveTheme(id: ThemeId) {
  try {
    localStorage.setItem(themeKey, id);
  } catch {
    /* Keep the choice for this visit even if storage fails. */
  }
  document.documentElement.dataset.theme = id;
}

export function applyTheme(id: ThemeId = readTheme()) {
  document.documentElement.dataset.theme = id;
}
