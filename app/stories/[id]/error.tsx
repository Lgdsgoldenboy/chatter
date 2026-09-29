"use client";

import Link from "next/link";

export default function StoryError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="page-container py-20 text-center">
      <h1 className="text-4xl">We couldn&apos;t open this story.</h1>

      <p role="alert" className="mx-auto mt-5 max-w-md text-muted">
        Something interrupted the request. Please try again.
      </p>

      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="button-primary">
          Try again
        </button>

        <Link href="/" className="button-secondary">
          Back to Chatter
        </Link>
      </div>
    </main>
  );
}
