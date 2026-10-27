"use client";

import { useRef, useState } from "react";

type Props = {
  url: string;
  label: string;
  onRefresh: () => void;
};

export default function StatusVideo({ url, label, onRefresh }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);

  const [source, setSource] = useState(url);
  const [failed, setFailed] = useState(false);

  const positionRef = useRef(0);
  const restorePositionRef = useRef(false);

  function reloadVideo() {
    const video = videoRef.current;

    if (video && Number.isFinite(video.currentTime)) {
      positionRef.current = Math.max(positionRef.current, video.currentTime);
    }

    if (source === url) {
      onRefresh();
      return;
    }

    restorePositionRef.current = true;
    setFailed(false);
    setSource(url);
  }

  function restorePosition() {
    if (!restorePositionRef.current) return;

    const video = videoRef.current;

    if (!video) return;

    const maximum = Number.isFinite(video.duration)
      ? Math.max(0, video.duration - 0.1)
      : positionRef.current;

    video.currentTime = Math.min(positionRef.current, maximum);
    restorePositionRef.current = false;
  }

  return (
    <div className="space-y-3">
      <video
        ref={videoRef}
        src={source}
        controls
        playsInline
        preload="none"
        aria-label={label}
        onTimeUpdate={() => {
          const video = videoRef.current;

          if (video && !video.error && Number.isFinite(video.currentTime)) {
            positionRef.current = video.currentTime;
          }
        }}
        onLoadedMetadata={restorePosition}
        onError={() => setFailed(true)}
        className="max-h-[32rem] w-full rounded-lg"
      />

      {failed && (
        <div role="status" className="text-sm">
          <p className="text-muted">
            The video couldn’t load. Refresh its access and try again.
          </p>

          <button
            type="button"
            onClick={reloadVideo}
            className="mt-2 text-primary underline"
          >
            {source === url ? "Refresh video access" : "Reload video"}
          </button>
        </div>
      )}
    </div>
  );
}
