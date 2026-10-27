"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FirebaseError } from "firebase/app";
import { onAuthStateChanged } from "firebase/auth";
import MarkdownContent from "@/features/stories/markdown-content";
import MediaManager from "@/features/stories/media-manager";
import MediaUpload from "@/features/stories/media-upload";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  readRecovery,
  recoveryKey,
  removeRecovery,
  writeRecovery,
} from "@/lib/draft-recovery";
import type { RecoveryDraft } from "@/lib/draft-recovery";
import { parseTagsInput } from "@/lib/story-tags";
import { loadOwnStory, saveStory, storyCategories } from "@/lib/stories";
import type { StoryCategory, StoryStatus } from "@/lib/stories";

type StoryEditorProps = {
  storyId?: string;
};

function editorError(error: unknown): string {
  if (error instanceof FirebaseError) {
    if (error.code === "permission-denied") {
      return "You don’t have permission to access or save this story.";
    }

    if (error.code === "unavailable") {
      return "Couldn’t reach the database. Check your connection and try again.";
    }

    return "Couldn’t complete the request. Please try again.";
  }

  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export default function StoryEditor({ storyId }: StoryEditorProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const savingRef = useRef(false);
  const savedIdRef = useRef<string | null>(storyId ?? null);
  const editorUserRef = useRef<string | null>(null);
  const recoveryKeyRef = useRef<string | null>(null);
  const uploadingRef = useRef(false);

  const [title, setTitle] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [category, setCategory] = useState<StoryCategory>("Literature");
  const [tagsText, setTagsText] = useState("");
  const [status, setStatus] = useState<StoryStatus>("draft");
  const [recovery, setRecovery] = useState<RecoveryDraft | null>(null);
  const [recoveryWarning, setRecoveryWarning] = useState("");

  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    async function load() {
      try {
        const auth = getFirebaseAuth();
        await auth.authStateReady();

        if (cancelled) return;

        const user = auth.currentUser;

        if (!user) {
          throw new Error("Please log in before editing stories.");
        }

        const userId = user.uid;
        editorUserRef.current = userId;

        unsubscribe = onAuthStateChanged(auth, (currentUser) => {
          if (!cancelled && currentUser?.uid !== userId) {
            window.location.reload();
          }
        });

        const story = storyId ? await loadOwnStory(storyId) : null;

        if (cancelled || auth.currentUser?.uid !== userId) return;

        const initial: RecoveryDraft = {
          title: story?.title ?? "",
          markdown: story?.markdown ?? "",
          category: story?.category ?? "Literature",
          tagsText: story?.tags.join(", ") ?? "",
        };

        setTitle(initial.title);
        setMarkdown(initial.markdown);
        setCategory(initial.category);
        setTagsText(initial.tagsText);
        setStatus(story?.status ?? "draft");

        const key = recoveryKey(userId, storyId);
        recoveryKeyRef.current = key;

        try {
          const saved = readRecovery(key);

          const differs =
            saved !== null &&
            (saved.title !== initial.title ||
              saved.markdown !== initial.markdown ||
              saved.category !== initial.category ||
              saved.tagsText !== initial.tagsText);

          if (differs) {
            setRecovery(saved);
          } else if (saved) {
            removeRecovery(key);
          }
        } catch {
          setRecoveryWarning(
            "We couldn’t read a recovery copy in this tab. Save your work to Firebase regularly.",
          );
        }
      } catch (loadError) {
        if (cancelled) return;

        setError(editorError(loadError));
        setLoadFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [storyId]);

  useEffect(() => {
    if (!dirty && !uploading) return;

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warnBeforeLeaving);

    return () => {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
    };
  }, [dirty, uploading]);

  function changeDraft(patch: Partial<RecoveryDraft>) {
    if (savingRef.current || recovery) return;

    if (
      !editorUserRef.current ||
      getFirebaseAuth().currentUser?.uid !== editorUserRef.current
    ) {
      setError("Your account changed. Refresh before continuing.");
      return;
    }

    const next: RecoveryDraft = {
      title,
      markdown,
      category,
      tagsText,
      ...patch,
    };

    if (
      next.title.length > 160 ||
      next.markdown.length > 100000 ||
      next.tagsText.length > 200
    ) {
      setError("This change exceeds the editor’s character limit.");
      return;
    }

    setTitle(next.title);
    setMarkdown(next.markdown);
    setCategory(next.category);
    setTagsText(next.tagsText);
    setDirty(true);
    setMessage("");
    setError("");

    try {
      const key = recoveryKeyRef.current;

      if (!key) throw new Error("Recovery is not ready.");

      writeRecovery(key, next);
      setRecoveryWarning("");
    } catch {
      setRecoveryWarning(
        "This tab couldn’t update its recovery copy. Save to Firebase before leaving.",
      );
    }
  }

  function restoreDraft() {
    if (!recovery) return;

    if (getFirebaseAuth().currentUser?.uid !== editorUserRef.current) {
      setError("Your account changed. Refresh before continuing.");
      return;
    }

    setTitle(recovery.title);
    setMarkdown(recovery.markdown);
    setCategory(recovery.category);
    setTagsText(recovery.tagsText);
    setRecovery(null);
    setDirty(true);
    setError("");
    setMessage("Recovered your writing. Save it when you’re ready.");
  }

  function discardRecovery() {
    try {
      const key = recoveryKeyRef.current;

      if (key) removeRecovery(key);

      setRecovery(null);
      setRecoveryWarning("");
    } catch {
      setRecoveryWarning(
        "We couldn’t remove the recovery copy. Please try again.",
      );
    }
  }

  function insertMarkdown(before: string, after = "", placeholder = "text") {
    const textarea = textareaRef.current;

    if (!textarea || pending) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = markdown.slice(start, end) || placeholder;

    const nextMarkdown =
      markdown.slice(0, start) +
      before +
      selected +
      after +
      markdown.slice(end);

    if (nextMarkdown.length > 100000) {
      setError("This insertion exceeds the editor’s character limit.");
      return;
    }

    changeDraft({ markdown: nextMarkdown });

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + before.length,
        start + before.length + selected.length,
      );
    });
  }

  async function handleSave(nextStatus: StoryStatus) {
    if (savingRef.current || uploadingRef.current || recovery) return;

    const expectedUserId = editorUserRef.current;

    if (
      !expectedUserId ||
      getFirebaseAuth().currentUser?.uid !== expectedUserId
    ) {
      setError("Your account changed. Refresh before saving.");
      return;
    }

    savingRef.current = true;
    setPending(true);
    setError("");
    setMessage("");

    try {
      const wasNew = !savedIdRef.current;

      const id = await saveStory(
        savedIdRef.current,
        {
          title,
          markdown,
          category,
          status: nextStatus,
          tags: parseTagsInput(tagsText),
        },
        expectedUserId,
      );

      try {
        const key = recoveryKeyRef.current;

        if (key) removeRecovery(key);

        setRecoveryWarning("");
      } catch {
        setRecoveryWarning(
          "Your story was saved, but this tab couldn’t remove its recovery copy.",
        );
      }

      savedIdRef.current = id;
      setStatus(nextStatus);
      setDirty(false);
      setRecovery(null);
      setMessage(
        nextStatus === "published"
          ? "Your story is published."
          : "Your draft is saved.",
      );

      if (wasNew) {
        router.replace(`/write/${id}`);
      }
    } catch (saveError) {
      console.error("Story save failed:", saveError);
      setError(editorError(saveError));
    } finally {
      savingRef.current = false;
      setPending(false);
    }
  }

  const wordCount = markdown.trim() ? markdown.trim().split(/\s+/).length : 0;

  if (loading) {
    return (
      <p role="status" className="p-8 text-muted">
        Loading your story…
      </p>
    );
  }

  if (loadFailed) {
    return (
      <section className="p-8">
        <h1 className="text-3xl">Couldn&apos;t open this story.</h1>
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
        <Link href="/feed" className="button-secondary mt-6">
          Back to feed
        </Link>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:py-12">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="eyebrow mb-3">
            {status === "published" ? "Published story" : "Your draft"}
          </p>
          <h1 className="text-3xl sm:text-4xl">Give your thoughts a home.</h1>
          <p className="mt-3 text-sm text-muted">
            {dirty ? "You have unsaved changes." : "Ready when you are."}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          {status === "draft" && (
            <button
              type="button"
              disabled={pending || uploading || recovery !== null}
              onClick={() => handleSave("draft")}
              className="button-secondary"
            >
              Save draft
            </button>
          )}

          <button
            type="button"
            disabled={pending || uploading || recovery !== null}
            onClick={() => handleSave("published")}
            className="button-primary"
          >
            {pending
              ? "Saving…"
              : status === "published"
                ? "Update story"
                : "Publish story"}
          </button>
        </div>
      </div>

      {recovery && (
        <section
          aria-labelledby="draft-recovery-heading"
          className="mt-6 rounded-md border border-border bg-surface-muted p-5"
        >
          <h2 id="draft-recovery-heading" className="text-xl">
            Recover unsaved writing?
          </h2>

          <p className="mt-2 text-sm text-muted">
            This tab contains a different copy of your writing. Restore it into
            the editor or discard it and keep the saved version. Restoring does
            not publish or save anything to Firebase.
          </p>

          <p className="mt-3 break-words text-sm font-medium">
            {recovery.title || "Untitled story"}
          </p>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={restoreDraft}
              className="button-primary"
            >
              Restore writing
            </button>

            <button
              type="button"
              onClick={discardRecovery}
              className="button-secondary"
            >
              Discard recovery copy
            </button>
          </div>
        </section>
      )}

      {recoveryWarning && (
        <p role="status" className="mt-4 text-sm text-danger">
          {recoveryWarning}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-md border border-danger/25
            bg-danger/5 p-4 text-sm text-danger"
        >
          {error}
        </p>
      )}

      {message && (
        <p
          role="status"
          className="mt-6 rounded-md bg-surface-muted
            p-4 text-sm text-primary"
        >
          {message}
        </p>
      )}

      <MediaUpload
        disabled={pending || recovery !== null || markdown.length > 98000}
        onBusyChange={(busy) => {
          uploadingRef.current = busy;
          setUploading(busy);
        }}
        onInsert={(mediaMarkdown) => {
          changeDraft({ markdown: markdown + mediaMarkdown });
          setPreview(false);
        }}
      />

      <MediaManager
        disabled={pending || uploading || dirty || recovery !== null}
        markdown={markdown}
      />

      {dirty && (
        <p className="mt-2 text-sm text-muted">
          Save your changes before managing uploaded files.
        </p>
      )}

      <fieldset
        disabled={pending || uploading || recovery !== null}
        className="mt-8 min-w-0"
      >
        <legend className="sr-only">Story details</legend>

        <label htmlFor="story-title" className="form-label">
          Story title
        </label>
        <input
          id="story-title"
          value={title}
          maxLength={160}
          onChange={(event) => changeDraft({ title: event.target.value })}
          placeholder="Every story starts somewhere"
          className="form-input font-serif text-2xl sm:text-3xl"
        />

        <div className="mt-5 max-w-xs">
          <label htmlFor="story-category" className="form-label">
            Category
          </label>
          <select
            id="story-category"
            value={category}
            onChange={(event) =>
              changeDraft({
                category: event.target.value as StoryCategory,
              })
            }
            className="form-input"
          >
            {storyCategories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-6">
          <label htmlFor="story-tags" className="form-label">
            Tags
          </label>

          <input
            id="story-tags"
            value={tagsText}
            onChange={(event) => changeDraft({ tagsText: event.target.value })}
            maxLength={200}
            placeholder="poetry, faith, personal-growth"
            aria-describedby="story-tags-help"
            autoCapitalize="none"
            spellCheck={false}
            className="form-input"
          />

          <p id="story-tags-help" className="mt-2 text-sm text-muted">
            Add up to five tags, separated by commas. Each tag can contain 1–30
            letters, numbers, or hyphens. Spaces become hyphens.
          </p>
        </div>

        <div
          className="mt-8 overflow-hidden rounded-lg
          border border-border bg-surface"
        >
          <div
            role="group"
            aria-label="Editor view"
            className="flex gap-2 border-b border-border p-3"
          >
            {[
              { label: "Write", value: false },
              { label: "Preview", value: true },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={preview === item.value}
                onClick={() => setPreview(item.value)}
                className={`min-h-11 rounded-md px-5 text-sm font-medium ${
                  preview === item.value
                    ? "bg-surface-muted text-primary"
                    : "text-muted hover:bg-background"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {preview ? (
            <div className="min-h-[420px] p-6 sm:p-8">
              <h2 className="mb-8 text-3xl sm:text-4xl">
                {title || "Untitled story"}
              </h2>

              {markdown.trim() ? (
                <div className="markdown-content">
                  <MarkdownContent markdown={markdown} />
                </div>
              ) : (
                <p className="text-muted">
                  Your formatted story will appear here.
                </p>
              )}
            </div>
          ) : (
            <>
              <div
                role="group"
                aria-label="Markdown formatting"
                className="flex flex-wrap gap-1 border-b border-border p-3"
              >
                {[
                  { label: "Bold", before: "**", after: "**" },
                  { label: "Italic", before: "*", after: "*" },
                  { label: "Heading", before: "\n## ", after: "\n" },
                  { label: "Quote", before: "\n> ", after: "\n" },
                  { label: "List", before: "\n- ", after: "\n" },
                  {
                    label: "Link",
                    before: "[",
                    after: "](https://example.com)",
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => insertMarkdown(item.before, item.after)}
                    className="min-h-11 rounded-md px-3
                      text-sm hover:bg-surface-muted"
                  >
                    {item.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    insertMarkdown(
                      "\n\n![",
                      "](https://example.com/image.jpg)\n\n",
                      "Describe your image",
                    )
                  }
                  className="rounded-md px-3 py-2 text-sm font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Image
                </button>

                <button
                  type="button"
                  onClick={() =>
                    insertMarkdown(
                      "\n\n[",
                      "](https://www.youtube.com/watch?v=VIDEO_ID)\n\n",
                      "Watch the accompanying video",
                    )
                  }
                  className="rounded-md px-3 py-2 text-sm font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Video
                </button>
              </div>

              <p
                id="story-media-help"
                className="border-b border-border px-6 py-3 text-sm text-muted"
              >
                Images: replace the example URL with a public image URL and
                describe the image inside the brackets. Videos: replace the
                example URL with a YouTube video link. Use Preview to check your
                media.
              </p>

              <label htmlFor="story-content" className="sr-only">
                Story content in Markdown
              </label>
              <textarea
                ref={textareaRef}
                id="story-content"
                aria-describedby="story-media-help"
                value={markdown}
                maxLength={100000}
                onChange={(event) =>
                  changeDraft({ markdown: event.target.value })
                }
                placeholder={
                  "Start with a thought…\n\nUse **bold**, *italic*, and ## headings."
                }
                className="block min-h-[420px] w-full bg-transparent
                  p-6 font-mono text-base leading-8 sm:p-8"
              />
            </>
          )}

          <div
            className="flex flex-wrap justify-between gap-3
            border-t border-border px-5 py-3 text-xs text-muted"
          >
            <span>{wordCount} words</span>
            <span>Markdown · Save before leaving</span>
          </div>
        </div>
      </fieldset>
    </section>
  );
}
