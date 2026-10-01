"use client";

import { useRef, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";

type MediaKind = "image" | "video";

type MediaItem = {
  publicId: string;
  url: string;
  bytes: number;
  format: string;
  createdAt: string;
  kind: MediaKind;
};

type MediaPage = {
  items: MediaItem[];
  nextCursor: string | null;
};

type Props = {
  disabled: boolean;
  markdown: string;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

async function mediaRequest(url: string, options: RequestInit = {}) {
  const auth = getFirebaseAuth();
  await auth.authStateReady();

  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please log in to manage your uploads.");
  }

  const token = await user.getIdToken();
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, {
    ...options,
    headers,
    cache: "no-store",
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Couldn’t complete the request.");
  }

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error("Your account changed. Refresh before continuing.");
  }

  return data;
}

export default function MediaManager({ disabled, markdown }: Props) {
  const busyRef = useRef(false);

  const [kind, setKind] = useState<MediaKind>("image");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadUploads(loadMore = false) {
    if (disabled || busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const params = new URLSearchParams({ kind });

      if (loadMore && nextCursor) {
        params.set("cursor", nextCursor);
      }

      const page: MediaPage = await mediaRequest(`/api/media?${params}`);

      setItems((previous) => {
        if (!loadMore) return page.items;

        return [
          ...new Map(
            [...previous, ...page.items].map((item) => [item.publicId, item]),
          ).values(),
        ];
      });

      setNextCursor(page.nextCursor);
      setLoaded(true);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function deleteUpload(item: MediaItem) {
    if (disabled || busyRef.current) return;

    const usedHere =
      markdown.includes(item.publicId) || markdown.includes(item.url);

    if (usedHere) {
      setError(
        "This file appears in the current editor. Remove its link and save the story before deleting it.",
      );
      return;
    }

    const confirmed = window.confirm(
      "Delete this file from Cloudinary?\n\n" +
        "Other drafts or published stories may still use it. " +
        "Those images or videos will stop working. " +
        "Their Markdown links will not be removed.\n\n" +
        "Only continue if you no longer need this file.",
    );

    if (!confirmed) return;

    busyRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await mediaRequest("/api/media", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicId: item.publicId,
          kind: item.kind,
        }),
      });

      setItems((previous) =>
        previous.filter((asset) => asset.publicId !== item.publicId),
      );

      setMessage("File deleted. Cached copies may remain visible briefly.");
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="manage-uploads-title"
      className="mt-6 rounded-md border border-border p-4"
    >
      <h2 id="manage-uploads-title" className="text-xl">
        Manage uploads
      </h2>

      <p className="mt-2 text-sm text-muted">
        Files uploaded through your Chatter account. Deleting a file affects
        every story that uses it.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="media-kind" className="form-label">
            File type
          </label>

          <select
            id="media-kind"
            value={kind}
            disabled={disabled || busy}
            className="form-input"
            onChange={(event) => {
              setKind(event.target.value as MediaKind);
              setItems([]);
              setNextCursor(null);
              setLoaded(false);
              setError("");
              setMessage("");
            }}
          >
            <option value="image">Images</option>
            <option value="video">Videos</option>
          </select>
        </div>

        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => void loadUploads()}
          className="button-secondary"
        >
          {busy ? "Please wait…" : loaded ? "Refresh uploads" : "Load uploads"}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}

      {message && (
        <p role="status" className="mt-4 text-sm text-primary">
          {message}
        </p>
      )}

      {loaded && items.length === 0 && (
        <p className="mt-4 text-sm text-muted">
          No uploads to show. If you just uploaded a file, refresh the list.
        </p>
      )}

      <ul className="mt-4 space-y-3">
        {items.map((item) => {
          const usedHere =
            markdown.includes(item.publicId) || markdown.includes(item.url);

          return (
            <li
              key={item.publicId}
              className="flex flex-wrap items-center justify-between gap-4
                rounded-md border border-border p-4"
            >
              <div className="min-w-0">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline"
                >
                  Open {item.kind} · {item.format.toUpperCase()}
                </a>

                <p className="mt-1 text-xs text-muted">
                  {(item.bytes / 1024 / 1024).toFixed(2)} MB ·{" "}
                  {new Date(item.createdAt).toLocaleDateString()}
                </p>

                <p className="mt-1 break-all text-xs text-muted">
                  {item.publicId.split("/").pop()}
                </p>

                {usedHere && (
                  <p className="mt-2 text-sm text-muted">Used in this editor</p>
                )}
              </div>

              <button
                type="button"
                disabled={disabled || busy || usedHere}
                onClick={() => void deleteUpload(item)}
                className="button-secondary"
              >
                Delete file
              </button>
            </li>
          );
        })}
      </ul>

      {nextCursor && (
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => void loadUploads(true)}
          className="button-secondary mt-4"
        >
          Load more
        </button>
      )}
    </section>
  );
}
