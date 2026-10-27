import Image from "next/image";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type MarkdownContentProps = {
  markdown: string;
};

function getYouTubeVideoId(href: string): string | null {
  try {
    const url = new URL(href);

    if (url.protocol !== "https:" || url.username || url.password || url.port) {
      return null;
    }

    const host = url.hostname.toLowerCase();
    const segments = url.pathname.split("/").filter(Boolean);
    let videoId: string | null = null;

    if (host === "youtu.be" && segments.length === 1) {
      videoId = segments[0];
    } else if (
      ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)
    ) {
      if (url.pathname === "/watch") {
        videoId = url.searchParams.get("v");
      } else if (
        segments.length === 2 &&
        ["embed", "shorts"].includes(segments[0])
      ) {
        videoId = segments[1];
      }
    }

    return videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : null;
  } catch {
    return null;
  }
}

export default function MarkdownContent({ markdown }: MarkdownContentProps) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      skipHtml
      components={{
        img({ src, alt, title }) {
          if (typeof src !== "string" || !src) return null;

          return (
            <span
              className="relative my-6 block aspect-[4/3] w-full
        overflow-hidden rounded-xl border border-border bg-surface-muted"
            >
              <Image
                src={src}
                alt={alt ?? ""}
                title={title}
                fill
                unoptimized
                loading="lazy"
                sizes="(max-width: 768px) 100vw, 704px"
                className="object-contain"
              />
            </span>
          );
        },
        a({ href, children, title }) {
          let uploadedVideo = false;

          try {
            const url = new URL(href ?? "");

            uploadedVideo =
              url.protocol === "https:" &&
              url.hostname === "res.cloudinary.com" &&
              !url.username &&
              !url.password &&
              !url.port &&
              url.pathname.includes("/video/upload/") &&
              /\.(mp4|webm)$/i.test(url.pathname);
          } catch {
            uploadedVideo = false;
          }

          if (uploadedVideo) {
            return (
              <span className="my-6 block">
                <video
                  src={href}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={
                    typeof children === "string" ? children : "Story video"
                  }
                  className="w-full rounded-xl border border-border bg-black"
                >
                  Your browser does not support this video.
                </video>

                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-sm"
                >
                  Open video
                </a>
              </span>
            );
          }

          const videoId = href ? getYouTubeVideoId(href) : null;

          if (videoId) {
            return (
              <span className="my-6 block">
                <span className="relative block aspect-video overflow-hidden rounded-xl border border-border bg-black">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${videoId}`}
                    title={
                      typeof children === "string" ? children : "YouTube video"
                    }
                    className="absolute inset-0 h-full w-full border-0"
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                </span>

                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-sm"
                >
                  Watch on YouTube
                </a>
              </span>
            );
          }

          return (
            <a href={href} title={title}>
              {children}
            </a>
          );
        },
      }}
    >
      {markdown}
    </ReactMarkdown>
  );
}
