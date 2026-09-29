import Link from "next/link";

export default function StoryNotFound() {
  return (
    <main
      className="page-container flex min-h-[70vh]
      flex-col items-center justify-center py-16 text-center"
    >
      <Link href="/" className="brand mb-10">
        chatter.
      </Link>

      <p className="eyebrow mb-4">Story unavailable</p>

      <h1 className="max-w-xl text-4xl tracking-tight sm:text-5xl">
        This page has turned.
      </h1>

      <p className="mt-5 max-w-md text-muted">
        The story may not exist, may have been removed, or may not have been
        published yet.
      </p>

      <Link href="/" className="button-primary mt-8">
        Back to Chatter
      </Link>
    </main>
  );
}
