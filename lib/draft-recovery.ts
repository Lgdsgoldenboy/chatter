import { storyCategories } from "@/lib/stories";
import type { StoryCategory } from "@/lib/stories";

export type RecoveryDraft = {
  title: string;
  markdown: string;
  category: StoryCategory;
};

export function recoveryKey(userId: string, storyId?: string) {
  return `chatter:recovery:v1:${userId}:${storyId ?? "new"}`;
}

export function readRecovery(key: string): RecoveryDraft | null {
  const raw = sessionStorage.getItem(key);

  if (!raw) return null;

  const value: unknown = JSON.parse(raw);

  if (
    typeof value !== "object" ||
    value === null ||
    !("title" in value) ||
    !("markdown" in value) ||
    !("category" in value) ||
    typeof value.title !== "string" ||
    typeof value.markdown !== "string" ||
    typeof value.category !== "string" ||
    value.title.length > 160 ||
    value.markdown.length > 100000 ||
    !storyCategories.includes(value.category as StoryCategory)
  ) {
    throw new Error("The recovery copy is invalid.");
  }

  return {
    title: value.title,
    markdown: value.markdown,
    category: value.category as StoryCategory,
  };
}

export function writeRecovery(key: string, draft: RecoveryDraft) {
  sessionStorage.setItem(key, JSON.stringify(draft));
}

export function removeRecovery(key: string) {
  sessionStorage.removeItem(key);
}
