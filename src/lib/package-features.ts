/**
 * Package feature normalization.
 *
 * `features` historically arrived as `string[]`, but the shared dev database
 * (also written by the newer admin UI) can contain the richer
 * `{ text, icon }` shape. Both shapes must render safely, and the icon must
 * not be lost when the value is passed around.
 */

export type NormalizedPackageFeature = {
  text: string;
  icon?: string;
};

export function normalizePackageFeatures(value: unknown): NormalizedPackageFeature[] {
  if (!Array.isArray(value)) return [];

  const normalized: NormalizedPackageFeature[] = [];
  for (const item of value) {
    if (typeof item === "string") {
      const text = item.trim();
      if (text) normalized.push({ text });
      continue;
    }

    if (item && typeof item === "object") {
      const record = item as { text?: unknown; icon?: unknown };
      if (typeof record.text !== "string") continue;
      const text = record.text.trim();
      if (!text) continue;
      const icon =
        typeof record.icon === "string" && record.icon.trim()
          ? record.icon.trim()
          : undefined;
      normalized.push(icon ? { text, icon } : { text });
    }
  }
  return normalized;
}
