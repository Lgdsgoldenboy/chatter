export type ReadingEntry = {
  storyId: string;
  category: string;
};

export function parseReadingHistory(value: unknown): ReadingEntry[] {
  if (!Array.isArray(value)) return [];

  const entries: ReadingEntry[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    if (
      typeof item !== "object" ||
      item === null ||
      !("storyId" in item) ||
      !("category" in item) ||
      typeof item.storyId !== "string" ||
      typeof item.category !== "string" ||
      seen.has(item.storyId)
    ) {
      continue;
    }

    entries.push({
      storyId: item.storyId,
      category: item.category,
    });

    seen.add(item.storyId);

    if (entries.length === 50) break;
  }

  return entries;
}

export function rankFeed<T extends { category: string }>(
  stories: readonly T[],
  interests: readonly string[],
  history: readonly ReadingEntry[],
): T[] {
  const selected = new Set(interests);
  const categoryCounts = new Map<string, number>();

  for (const entry of history) {
    categoryCounts.set(
      entry.category,
      (categoryCounts.get(entry.category) ?? 0) + 1,
    );
  }

  return stories
    .map((story, index) => ({ story, index }))
    .sort((a, b) => {
      const interestDifference =
        Number(selected.has(b.story.category)) -
        Number(selected.has(a.story.category));

      const historyDifference =
        (categoryCounts.get(b.story.category) ?? 0) -
        (categoryCounts.get(a.story.category) ?? 0);

      return interestDifference || historyDifference || a.index - b.index;
    })
    .map(({ story }) => story);
}
