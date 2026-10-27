import { describe, expect, it } from "vitest";
import {
  normalizeTag,
  parseTagsInput,
  readStoryTags,
} from "../../lib/story-tags";

describe("story tags", () => {
  it("normalizes case, hashtags, and spaces", () => {
    expect(normalizeTag(" #Personal Growth ")).toBe("personal-growth");
  });

  it("removes duplicates and empty entries", () => {
    expect(parseTagsInput("Poetry, poetry, , Faith,")).toEqual([
      "poetry",
      "faith",
    ]);
  });

  it("rejects more than five distinct tags", () => {
    expect(() => parseTagsInput("a,b,c,d,e,f")).toThrow(
      "Add no more than five tags.",
    );
  });

  it("rejects invalid characters and excessive length", () => {
    expect(() => normalizeTag("faith!")).toThrow();
    expect(() => normalizeTag("a".repeat(31))).toThrow();
  });

  it("supports old stories without tags", () => {
    expect(readStoryTags(undefined)).toEqual([]);
  });
});
