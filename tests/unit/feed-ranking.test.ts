import { describe, expect, it } from "vitest";
import { parseReadingHistory, rankFeed } from "../../lib/feed-ranking";

describe("feed ranking", () => {
  const stories = [
    { id: "design", category: "Design" },
    { id: "literature", category: "Literature" },
    { id: "technology", category: "Technology" },
  ];

  const history = [
    { storyId: "a", category: "Technology" },
    { storyId: "b", category: "Technology" },
    { storyId: "c", category: "Design" },
  ];

  it("keeps selected interests above more frequently read categories", () => {
    const result = rankFeed(stories, ["Literature"], history);

    expect(result.map((story) => story.id)).toEqual([
      "literature",
      "technology",
      "design",
    ]);

    expect(stories.map((story) => story.id)).toEqual([
      "design",
      "literature",
      "technology",
    ]);
  });

  it("preserves the original order without personalization signals", () => {
    expect(rankFeed(stories, [], [])).toEqual(stories);
  });

  it("uses history when no interests are selected", () => {
    expect(rankFeed(stories, [], history).map((story) => story.id)).toEqual([
      "technology",
      "design",
      "literature",
    ]);
  });

  it("ignores invalid and duplicate history entries", () => {
    expect(
      parseReadingHistory([
        null,
        { storyId: "a", category: "Technology" },
        { storyId: "a", category: "Technology" },
        { storyId: 123, category: "Design" },
      ]),
    ).toEqual([{ storyId: "a", category: "Technology" }]);
  });

  it("keeps at most 50 history entries", () => {
    const entries = Array.from({ length: 60 }, (_, index) => ({
      storyId: String(index),
      category: "Literature",
    }));

    expect(parseReadingHistory(entries)).toEqual(entries.slice(0, 50));
  });
});
