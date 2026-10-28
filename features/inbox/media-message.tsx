"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import { downloadInboxMedia } from "@/lib/inbox-media-client";
import type { MediaAttachment } from "@/lib/inbox-media-content";
import styles from "./inbox-media.module.css";

export default function MediaMessage({
  attachment,
  accessToken,
}: {
  attachment: MediaAttachment;
  accessToken?: string;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(!!accessToken);
  const [error, setError] = useState("");
  const live = useRef(true);
  const objectUrl = useRef("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    live.current = true;
    const initialUid = getFirebaseAuth().currentUser?.uid;
    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (user) => {
      if (user?.uid !== initialUid) {
        controller.current?.abort();
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = "";
        setUrl("");
        setBusy(false);
      }
    });
    return () => {
      live.current = false;
      unsubscribe();
      controller.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = "";
    };
  }, []);
  useEffect(() => {
    if (!accessToken) return;
    const next = new AbortController();
    controller.current = next;
    void downloadInboxMedia(attachment, accessToken, next.signal)
      .then((blob) => {
        if (!live.current || next.signal.aborted || controller.current !== next)
          return;
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = URL.createObjectURL(blob);
        setUrl(objectUrl.current);
      })
      .catch((failure: unknown) => {
        if (live.current && !next.signal.aborted && controller.current === next)
          setError(
            failure instanceof Error
              ? failure.message
              : "Could not load attachment.",
          );
      })
      .finally(() => {
        if (live.current && controller.current === next) setBusy(false);
      });
    return () => next.abort();
  }, [accessToken, attachment]);

  async function load() {
    if (busy) return;
    setBusy(true);
    setError("");
    const next = new AbortController();
    controller.current = next;
    try {
      const blob = await downloadInboxMedia(
        attachment,
        accessToken,
        next.signal,
      );
      if (!live.current || next.signal.aborted) return;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(blob);
      setUrl(objectUrl.current);
    } catch (failure) {
      if (live.current && !next.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not load attachment.",
        );
    } finally {
      if (live.current) setBusy(false);
    }
  }
  const isVideo = attachment.mime.startsWith("video/");
  return (
    <div className={styles.received}>
      {url ? (
        isVideo ? (
          <video
            className={styles.player}
            src={url}
            controls
            playsInline
            preload="metadata"
            controlsList={accessToken ? "nodownload" : undefined}
            aria-label={attachment.name}
            onError={() =>
              setError(
                "This video cannot play in your browser. Try an MP4 using H.264 or a WebM video.",
              )
            }
          />
        ) : (
          <Image
            className={styles.photo}
            src={url}
            alt={attachment.name}
            width={640}
            height={480}
            unoptimized
            onError={() => setError("This image could not be displayed.")}
          />
        )
      ) : (
        <button
          type="button"
          className={styles.load}
          disabled={busy}
          onClick={() => void load()}
        >
          {busy
            ? "Loading attachment…"
            : `Load ${isVideo ? "video" : "photo"} · ${(attachment.size / 1048576).toFixed(1)} MB`}
        </button>
      )}
      <span className={styles.filename}>{attachment.name}</span>
      {accessToken && !url && (
        <small>
          Load now. This opened attachment has a short access window.
        </small>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
