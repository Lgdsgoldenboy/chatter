import Link from "next/link";
import BookmarkButton from "@/features/stories/bookmark-button";
import ShareStory from "@/features/stories/share-story";
import StoryDiscussion from "@/features/stories/story-discussion";
import RecordView from "@/features/analytics/record-view";
import MarkdownContent from "@/features/stories/markdown-content";
import { readingMinutes } from "@/lib/story-format";
import type { PublicStory } from "@/lib/server-stories";

export default function StoryReader({ story }: { story: PublicStory }) {
  const updatedDate = story.updatedAt
    ? new Date(story.updatedAt).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;

  return (
    <main className="mx-auto max-w-3xl px-6 py-12 sm:px-8 sm:py-16">
      <RecordView storyId={story.id} />

      <article>
        <header className="border-b border-border pb-8">
          <p className="eyebrow mb-5">{story.category}</p>

          <h1 className="break-words text-4xl tracking-tight sm:text-5xl">
            {story.title}
          </h1>

          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
            {story.authorId ? (
              <Link
                href={`/authors/${encodeURIComponent(story.authorId)}`}
                className="text-sm font-medium text-primary hover:underline"
              >
                {story.authorName}
              </Link>
            ) : (
              <p className="text-sm font-medium">{story.authorName}</p>
            )}

            <span className="text-sm text-muted">
              {readingMinutes(story.markdown)} min read
            </span>

            {story.updatedAt && updatedDate && (
              <time dateTime={story.updatedAt} className="text-sm text-muted">
                Updated {updatedDate}
              </time>
            )}
          </div>

          {story.tags.length > 0 && (
            <ul aria-label="Story tags" className="mt-6 flex flex-wrap gap-2">
              {story.tags.map((tag) => (
                <li key={tag}>
                  <Link
                    href={`/explore?tag=${encodeURIComponent(tag)}`}
                    className="inline-flex min-h-11 items-center rounded-full
                      bg-surface-muted px-4 py-2 text-sm text-primary
                      hover:underline"
                  >
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-6 flex flex-wrap items-start gap-3">
            <BookmarkButton storyId={story.id} />

            <ShareStory key={story.id} storyId={story.id} title={story.title} />
          </div>
        </header>

        <div className="markdown-content py-10 text-lg">
          <MarkdownContent markdown={story.markdown} />
        </div>

        <StoryDiscussion key={story.id} storyId={story.id} />

        <footer className="border-t border-border pt-7">
          <p className="font-serif text-xl">
            Thanks for spending a little time with this story.
          </p>

          <Link href="/feed" className="button-secondary mt-5">
            Explore more stories
          </Link>
        </footer>
      </article>
    </main>
  );
}
