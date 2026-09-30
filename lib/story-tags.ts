export function normalizeTag(value: string): string {
  const tag = value.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");

  if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(tag)) {
    throw new Error(
      "Each tag must contain 1–30 characters: letters, numbers, or hyphens.",
    );
  }

  return tag;
}

export function parseTagsInput(value: string): string[] {
  const tags = [
    ...new Set(
      value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .map(normalizeTag),
    ),
  ];

  if (tags.length > 5) {
    throw new Error("Add no more than five tags.");
  }

  return tags;
}

export function readStoryTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return [
    ...new Set(
      value.filter(
        (tag): tag is string =>
          typeof tag === "string" && /^[a-z0-9][a-z0-9-]{0,29}$/.test(tag),
      ),
    ),
  ].slice(0, 5);
}
