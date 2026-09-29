import { describe, expect, it } from "vitest";
import { readingMinutes, storyExcerpt } from "../../lib/story-format";

describe("readingMinutes", () => {
  it("shows a minimum of one minute for empty or short stories", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutes("   \n   ")).toBe(1);
    expect(readingMinutes("A short story.")).toBe(1);
  });

  it("rounds up when a story exceeds a whole reading minute", () => {
    const twoHundredWords = Array(200).fill("word").join(" ");
    const twoHundredAndOneWords = Array(201).fill("word").join(" ");

    expect(readingMinutes(twoHundredWords)).toBe(1);
    expect(readingMinutes(twoHundredAndOneWords)).toBe(2);
  });

  it("handles spaces, tabs, and newlines between words", () => {
    const story = Array(201).fill("word").join(" \n\t ");

    expect(readingMinutes(story)).toBe(2);
  });
});

describe("storyExcerpt", () => {
  it("keeps readable text while removing Markdown formatting", () => {
    const markdown = [
      "# Finding your voice",
      "",
      "A **bold** idea with a [useful guide](https://example.com).",
    ].join("\n");

    expect(storyExcerpt(markdown)).toBe(
      "Finding your voice A bold idea with a useful guide.",
    );
  });

  it("excludes images and fenced code from the excerpt", () => {
    const markdown = [
      "Before the image.",
      "",
      "![A landscape](https://example.com/landscape.jpg)",
      "",
      "```ts",
      'const privateExample = "not part of the excerpt";',
      "```",
      "",
      "After the code.",
    ].join("\n");

    expect(storyExcerpt(markdown)).toBe("Before the image. After the code.");
  });

  it("returns an empty excerpt for whitespace-only content", () => {
    expect(storyExcerpt("   \n\t   ")).toBe("");
  });
});
