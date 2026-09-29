export function readingMinutes(markdown: string): number {
  const words = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;

  return Math.max(1, Math.ceil(words / 200));
}

export function storyExcerpt(markdown: string): string {
  const plainText = markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#*_>`~|]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return plainText.length > 180
    ? `${plainText.slice(0, 180).trimEnd()}…`
    : plainText;
}
