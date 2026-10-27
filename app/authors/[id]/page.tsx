import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "@/components/layout/site-header";
import ProfileImage from "@/components/ui/profile-image";
import FollowControls from "@/features/profile/follow-controls";
import StatusPanel from "@/features/profile/status-panel";
import { getAuthorStories, getPublicAuthor } from "@/lib/server-authors";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ after?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const author = await getPublicAuthor(id);

  if (!author) {
    return { title: "Author not found" };
  }

  return {
    title: author.displayName,
    description:
      author.bio || `Read stories by ${author.displayName} on Chatter.`,
  };
}

export default async function AuthorPage({ params, searchParams }: Props) {
  const { id } = await params;
  const author = await getPublicAuthor(id);

  if (!author) notFound();

  const search = await searchParams;
  const after = typeof search.after === "string" ? search.after : undefined;
  const stories = await getAuthorStories(id, after);
  const profileHref = `/authors/${encodeURIComponent(id)}`;

  const initials =
    author.displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "CW";

  return (
    <>
      <SiteHeader />

      <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <ProfileImage
          src={author.coverUrl}
          alt=""
          cover
          className="aspect-[3/1] w-full"
        />

        <section className="mt-6 flex flex-col gap-5 sm:flex-row">
          <ProfileImage
            src={author.avatarUrl}
            alt={`${author.displayName}'s profile picture`}
            fallback={initials}
            className="size-24 font-serif text-3xl"
          />

          <div className="min-w-0">
            <h1 className="break-words text-4xl sm:text-5xl">
              {author.displayName}
            </h1>

            <FollowControls userId={author.id} />

            {author.bio && (
              <p className="mt-4 whitespace-pre-wrap break-words leading-relaxed text-muted">
                {author.bio}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-5 text-sm">
              {author.location && (
                <span className="text-muted">{author.location}</span>
              )}

              {author.website && (
                <a
                  href={author.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  Visit website
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </div>

            <Link
              href={`/inbox?with=${encodeURIComponent(author.id)}`}
              className="button-primary mt-5"
            >
              Message author
            </Link>
          </div>
        </section>

        <StatusPanel authorId={author.id} />

        <section className="mt-12 border-t border-border pt-8">
          <h2 className="text-3xl">Published stories</h2>

          {stories.items.length === 0 ? (
            <p className="mt-5 text-muted">
              {after
                ? "No more stories on this page."
                : "No published stories yet."}
            </p>
          ) : (
            <div className="mt-5 divide-y divide-border">
              {stories.items.map((story) => (
                <article key={story.id} className="py-6">
                  <p className="eyebrow mb-3">{story.category}</p>

                  <h3 className="text-2xl">
                    <Link
                      href={`/stories/${story.id}`}
                      className="hover:text-primary hover:underline"
                    >
                      {story.title}
                    </Link>
                  </h3>

                  {story.updatedAt && (
                    <time
                      dateTime={story.updatedAt}
                      className="mt-3 block text-sm text-muted"
                    >
                      Updated{" "}
                      {new Date(story.updatedAt).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                    </time>
                  )}
                </article>
              ))}
            </div>
          )}

          <nav
            aria-label="Author story pages"
            className="mt-6 flex flex-wrap gap-3"
          >
            {after && (
              <Link href={profileHref} className="button-secondary">
                Latest stories
              </Link>
            )}

            {stories.nextCursor && (
              <Link
                href={`${profileHref}?after=${encodeURIComponent(
                  stories.nextCursor,
                )}`}
                className="button-secondary"
              >
                Older stories
              </Link>
            )}
          </nav>
        </section>
      </main>
    </>
  );
}
