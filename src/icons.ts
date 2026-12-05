/**
 * Topical fallback icon per category, matching the official OpenUI React pack.
 * When an icon name does not resolve, the category's representative Lucide icon
 * is tried before giving up.
 */
const CATEGORY_FALLBACKS: Record<string, string> = {
  accessibility: "accessibility",
  account: "user",
  animals: "cat",
  arrows: "arrow-right",
  brands: "box",
  buildings: "building",
  charts: "chart-line",
  communication: "message-square",
  connectivity: "wifi",
  cursors: "mouse-pointer",
  design: "palette",
  development: "code",
  devices: "smartphone",
  emoji: "smile",
  files: "file",
  finance: "dollar-sign",
  "food-beverage": "cooking-pot",
  gaming: "gamepad",
  home: "house",
  layout: "layout",
  mail: "mail",
  math: "calculator",
  medical: "heart-pulse",
  multimedia: "music",
  nature: "tree-pine",
  navigation: "map-pin",
  notifications: "bell",
  people: "users",
  photography: "camera",
  science: "microscope",
  seasons: "sun",
  security: "shield",
  shapes: "circle",
  shopping: "shopping-cart",
  social: "share-2",
  sports: "trophy",
  sustainability: "leaf",
  text: "type",
  time: "clock",
  tools: "wrench",
  transportation: "car",
  travel: "plane",
  weather: "cloud"
};

const GENERIC_FALLBACK = "circle-dot";

/** The representative Lucide icon for a category, or the generic dot. */
export function iconCategoryFallback(category?: string): string {
  return CATEGORY_FALLBACKS[String(category ?? "").trim().toLowerCase()] ?? GENERIC_FALLBACK;
}

/**
 * Candidate Obsidian/Lucide icon names in lookup order: the requested name
 * (raw and kebab-case), then the category fallback. Duplicates are removed.
 */
export function iconLookupNames(name: string, category?: string): string[] {
  const raw = String(name ?? "").trim();
  const kebab = raw
    .replace(/[\s_]+/g, "-")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Za-z])(\d)/g, "$1-$2")
    .toLowerCase();

  const names = raw ? [raw] : [];
  if (kebab && !names.includes(kebab)) names.push(kebab);
  const fallback = iconCategoryFallback(category);
  if (fallback && !names.includes(fallback)) names.push(fallback);
  return names;
}
