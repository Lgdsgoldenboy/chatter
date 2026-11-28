import Image from "next/image";
import Link from "next/link";
import SiteHeader from "@/components/layout/site-header";

const topics = [
  "Literature",
  "Technology",
  "Culture",
  "Design",
  "Personal growth",
];

const stories = [
  {
    id: "slower-internet",
    category: "Technology",
    title: "A slower, more intentional internet",
    excerpt:
      "What happens when we design technology to serve our attention, not consume it?",
    author: "Daniel Kim",
    initials: "DK",
    readingTime: "6 min read",
    image: "/images/writing-desk.jpg",
    imageAlt: "A desk with a notebook and warm light for writing",
  },
  {
    id: "stories-we-carry",
    category: "Culture",
    title: "The stories we carry with us",
    excerpt: "How the places, people, and books we love shape who we become.",
    author: "Elena Park",
    initials: "EP",
    readingTime: "7 min read",
    image: "/images/mountain-lake.jpg",
    imageAlt: "A quiet mountain lake with reflections and open sky",
  },
  {
    id: "building-things",
    category: "Design",
    title: "What building things teaches us",
    excerpt:
      "On patience, problem-solving, and the quiet satisfaction of creating something real.",
    author: "Marcus Reid",
    initials: "MR",
    readingTime: "9 min read",
    image: "/images/writer.jpg",
    imageAlt: "A writer focused on a page in a quiet studio",
  },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />

      <main id="main-content">
        {/* Hero */}
        <section
          aria-labelledby="hero-heading"
          className="page-container grid items-center gap-12 py-12
            md:py-16 lg:grid-cols-2 lg:gap-16 lg:py-20"
        >
          <div>
            <p className="eyebrow mb-6">A home for curious minds</p>

            <h1
              id="hero-heading"
              className="max-w-xl text-5xl tracking-tight
                sm:text-6xl lg:text-7xl"
            >
              Good stories deserve your time.
            </h1>

            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">
              Discover ideas that stay with you. Read thoughtful stories, find
              your people, and share a perspective only you can.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <Link href="#stories" className="button-primary">
                Start reading
              </Link>

              <Link href="/signup" className="button-secondary">
                Start writing
              </Link>
            </div>

            <p
              className="mt-10 max-w-xs border-l-2 border-primary/30
              pl-4 font-serif text-base italic text-muted"
            >
              Different perspectives.
              <br />A brighter tomorrow.
            </p>
          </div>

          <div className="relative pb-12 sm:pb-8">
            <div
              className="relative aspect-[5/4] overflow-hidden
              rounded-lg bg-surface-muted lg:aspect-square"
            >
              <Image
                src="/images/chatter-hero.jpg"
                alt="A person reading thoughtfully beside natural light"
                fill
                preload
                sizes="(max-width: 1023px) 100vw, 50vw"
                className="object-cover"
              />
            </div>

            <div
              className="absolute right-3 bottom-0 left-6
              rounded-md border border-border bg-background p-6
              shadow-sm sm:right-0 sm:left-auto sm:max-w-sm"
            >
              <p className="eyebrow mb-3 text-accent-warm">Featured story</p>

              <h2 className="text-2xl">
                The quiet joy of getting lost in a good book
              </h2>

              <div className="mt-5 flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center
                    rounded-full bg-surface-muted text-xs font-semibold
                    text-primary"
                >
                  AO
                </span>

                <div>
                  <p className="text-sm font-medium">Amara Okafor</p>
                  <p className="text-xs text-muted">Literature · 8 min read</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Topic strip */}
        <div className="border-y border-border">
          <div className="page-container">
            <ul
              aria-label="Topics on Chatter"
              className="flex flex-wrap justify-center gap-x-8 gap-y-3 py-6"
            >
              {topics.map((topic) => (
                <li key={topic} className="text-sm text-muted">
                  {topic}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Featured stories */}
        <section
          id="stories"
          aria-labelledby="stories-heading"
          className="page-container py-16 md:py-20"
        >
          <div className="mb-10">
            <p className="eyebrow mb-3">Discover Chatter</p>

            <h2
              id="stories-heading"
              className="text-3xl tracking-tight sm:text-4xl lg:text-5xl"
            >
              Find your next great read.
            </h2>

            <p className="mt-4 text-muted">
              Thoughtful stories. Fewer distractions. A more curious you.
            </p>
          </div>

          <div className="grid gap-10 md:grid-cols-3 md:gap-7">
            {stories.map((story) => (
              <article key={story.id} className="flex flex-col">
                <div
                  className="relative mb-5 aspect-[16/10]
                  overflow-hidden rounded-md bg-surface-muted"
                >
                  <Image
                    src={story.image}
                    alt={story.imageAlt}
                    fill
                    sizes="(max-width: 767px) 100vw, 33vw"
                    className="object-cover"
                  />
                </div>

                <p className="eyebrow mb-3">{story.category}</p>

                <h3 className="text-2xl tracking-tight">{story.title}</h3>

                <p className="mt-3 flex-1 text-base text-muted">
                  {story.excerpt}
                </p>

                <div className="mt-6 flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-9 shrink-0 items-center justify-center
                      rounded-full bg-surface-muted text-xs font-semibold
                      text-primary"
                  >
                    {story.initials}
                  </span>

                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="text-sm font-medium">{story.author}</span>
                    <span className="text-xs text-muted">
                      · {story.readingTime}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Writing section */}
        <section
          id="writers"
          aria-labelledby="writers-heading"
          className="section-cream"
        >
          <div
            className="page-container grid items-center gap-10 py-16
            md:py-20 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16"
          >
            <div>
              <p className="eyebrow mb-4">For the words only you can write</p>

              <h2
                id="writers-heading"
                className="max-w-md text-4xl tracking-tight sm:text-5xl"
              >
                A place for your words to grow.
              </h2>

              <p className="mt-6 max-w-md text-lg text-muted">
                Write in a focused Markdown editor, publish your stories, build
                a community around your ideas, and understand your readership —
                all in one place.
              </p>

              <Link href="/signup" className="button-primary mt-8">
                Start writing
              </Link>
            </div>

            <figure
              className="min-w-0 overflow-hidden rounded-lg
              border border-border bg-background shadow-sm"
            >
              <figcaption
                className="flex flex-wrap items-center
                justify-between gap-3 border-b border-border px-6 py-4"
              >
                <span className="text-sm font-medium text-primary">
                  Your writing space
                </span>
                <span className="text-xs text-muted">Editor preview</span>
              </figcaption>

              <div className="p-6 sm:p-9">
                <p className="eyebrow mb-5">Draft · Personal growth</p>

                <h3 className="text-3xl sm:text-4xl">
                  Every story starts somewhere
                </h3>

                <div className="mt-7 space-y-4 text-muted">
                  <p>
                    Sometimes, all you need is a quiet moment and a thought you
                    can&apos;t let go of.
                  </p>
                  <p>
                    Not a perfect opening. Not all the answers. Just something
                    worth putting into words.
                  </p>
                  <p className="font-serif italic text-foreground">
                    What story have you been waiting to tell?
                  </p>
                </div>
              </div>

              <div
                className="flex flex-wrap justify-between gap-3
                border-t border-border px-6 py-4 text-xs text-muted"
              >
                <span>Markdown supported</span>
                <span>A little space to think.</span>
              </div>
            </figure>
          </div>
        </section>

        {/* About and final call to action */}
        <section
          id="about"
          aria-labelledby="about-heading"
          className="bg-primary text-primary-foreground"
        >
          <div className="page-container py-16 text-center md:py-20">
            <p
              className="mb-5 text-xs font-semibold uppercase
              tracking-[0.18em] text-primary-foreground/75"
            >
              Room for words. Space for thought.
            </p>

            <h2
              id="about-heading"
              className="mx-auto max-w-3xl text-4xl tracking-tight
                sm:text-5xl"
            >
              Come for a story.
              <br />
              Stay for the conversation.
            </h2>

            <p
              className="mx-auto mt-6 max-w-xl text-base
              leading-relaxed text-primary-foreground/80"
            >
              Chatter is a home for people who love to read, write, and see the
              world through someone else&apos;s words.
            </p>

            <Link
              href="/signup"
              className="mt-8 inline-flex min-h-12 items-center
                justify-center rounded-md bg-background px-8 py-3
                text-sm font-semibold text-primary transition-colors
                hover:bg-primary-foreground focus-visible:outline-primary-foreground"
            >
              Join Chatter
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div
          className="page-container flex flex-col items-start
          justify-between gap-6 py-8 sm:flex-row sm:items-center"
        >
          <Link href="/" className="brand text-3xl" aria-label="Chatter home">
            chatter.
          </Link>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap gap-6 text-sm text-muted"
          >
            <Link href="#about" className="hover:text-primary">
              About
            </Link>
            <Link href="#stories" className="hover:text-primary">
              Explore
            </Link>
            <Link href="#writers" className="hover:text-primary">
              For writers
            </Link>
          </nav>

          <p className="text-xs text-muted">
            © {new Date().getFullYear()} Chatter
          </p>
        </div>
      </footer>
    </>
  );
}
