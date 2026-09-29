import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen lg:grid lg:grid-cols-[0.85fr_1.15fr]">
      <aside
        className="hidden flex-col justify-between bg-primary
        px-12 py-10 text-primary-foreground lg:flex xl:px-16"
      >
        <Link
          href="/"
          className="font-serif text-4xl font-semibold tracking-tight"
        >
          chatter.
        </Link>

        <div className="max-w-md py-16">
          <p
            className="mb-6 text-xs font-semibold uppercase
            tracking-[0.2em] text-primary-foreground/70"
          >
            A home for curious minds
          </p>

          <h2 className="text-5xl tracking-tight xl:text-6xl">
            Your next chapter starts here.
          </h2>

          <p className="mt-7 max-w-sm text-lg leading-relaxed text-primary-foreground/80">
            Discover thoughtful stories, share your perspective, and find people
            who see the world a little differently.
          </p>

          <div className="mt-12 border-t border-primary-foreground/25 pt-8">
            <p className="font-serif text-2xl italic">
              Room for words.
              <br />
              Space for thought.
            </p>
          </div>
        </div>

        <p className="text-xs uppercase tracking-[0.18em] text-primary-foreground/70">
          Good writers. Brighter conversations.
        </p>
      </aside>

      <div className="flex min-h-screen flex-col px-6 py-7 sm:px-10">
        <header className="flex items-center justify-between gap-5">
          <Link href="/" className="brand text-3xl lg:invisible">
            chatter.
          </Link>

          <Link href="/" className="text-sm text-muted hover:text-primary">
            ← Back to home
          </Link>
        </header>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </div>
    </main>
  );
}
