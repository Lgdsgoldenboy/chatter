"use client";

import { useRef, useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";

type ShareStoryProps = {
  storyId: string;
  title: string;
};

export default function ShareStory({ storyId, title }: ShareStoryProps) {
  const busyRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [manualUrl, setManualUrl] = useState("");

  function getStoryUrl() {
    return new URL(
      `/stories/${encodeURIComponent(storyId)}`,
      window.location.origin,
    ).href;
  }

  async function copyUrl(url: string) {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }

      await navigator.clipboard.writeText(url);
      setCopied(true);
      setManualUrl("");
      setMessage("Story link copied.");
    } catch {
      setManualUrl(url);
      setMessage(
        "Automatic copying is unavailable. Select and copy the link below.",
      );
    }
  }

  async function handleAction(action: "share" | "copy") {
    if (busyRef.current) return;

    busyRef.current = true;
    setPending(true);
    setCopied(false);
    setMessage("");
    setManualUrl("");

    const url = getStoryUrl();

    try {
      if (action === "copy" || !navigator.share) {
        await copyUrl(url);
        return;
      }

      await navigator.share({
        title,
        url,
      });
    } catch (error) {
      // Closing the sharing menu is a normal user action.
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }

      setManualUrl(url);
      setMessage(
        "Sharing is unavailable. Use Copy link or copy the link below.",
      );
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void handleAction("share")}
          disabled={pending}
          className="button-secondary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Share2 size={18} aria-hidden="true" />
          Share
        </button>

        <button
          type="button"
          onClick={() => void handleAction("copy")}
          disabled={pending}
          className="button-secondary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {copied ? (
            <Check size={18} aria-hidden="true" />
          ) : (
            <Copy size={18} aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>

      <p role="status" className="mt-2 text-sm text-muted">
        {message}
      </p>

      {manualUrl && (
        <label className="mt-3 block">
          <span className="form-label">Story link</span>
          <input
            type="url"
            readOnly
            value={manualUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="form-input w-full"
          />
        </label>
      )}
    </div>
  );
}
