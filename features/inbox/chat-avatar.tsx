"use client";
import Image from "next/image";
import { useState } from "react";
export default function ChatAvatar({
  name,
  src,
  size = 48,
}: {
  name: string;
  src?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?";
  return (
    <span
      className="chat-avatar"
      style={{ inlineSize: size, blockSize: size }}
      aria-hidden="true"
    >
      {src && failed !== src ? (
        <Image
          src={src}
          alt=""
          width={size}
          height={size}
          unoptimized
          onError={() => setFailed(src)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
