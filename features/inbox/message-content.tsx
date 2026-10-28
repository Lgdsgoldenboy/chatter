"use client";
import { useMemo } from "react";
import { readMedia, MEDIA_PREFIX } from "@/lib/inbox-media-content";
import MediaMessage from "./media-message";
import Image from "next/image";
import { readSticker, STICKER_PREFIX } from "@/lib/message-content";
import styles from "./expressions.module.css";

export default function MessageContent({
  value,
  accessToken,
}: {
  value: string;
  accessToken?: string;
}) {
  const media = useMemo(() => readMedia(value), [value]);
  if (media)
    return (
      <MediaMessage
        key={value + (accessToken ?? "")}
        attachment={media}
        accessToken={accessToken}
      />
    );
  const sticker = readSticker(value);
  if (sticker)
    return (
      <Image
        className={styles.messageSticker}
        src={sticker.dataUrl}
        alt={sticker.label}
        width={160}
        height={160}
        unoptimized
      />
    );
  return (
    <p>
      {value.startsWith(STICKER_PREFIX) || value.startsWith(MEDIA_PREFIX)
        ? "This attachment could not be displayed."
        : value}
    </p>
  );
}
