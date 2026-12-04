export const reservedSlugs = new Set([
  "studio",
  "api",
  "auth",
  "bulk",
  "analytics",
  "developers",
  "q",
  "bio",
]);

export const customSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeCustomSlug(value: string): string {
  return value.trim().toLowerCase();
}

export function customSlugStatus(value: string): "available" | "invalid" | "reserved" {
  const slug = normalizeCustomSlug(value);
  if (reservedSlugs.has(slug)) return "reserved";
  if (slug.length < 3 || slug.length > 40 || !customSlugPattern.test(slug)) {
    return "invalid";
  }
  return "available";
}
