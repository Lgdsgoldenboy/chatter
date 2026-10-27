"use client";

import Image from "next/image";
import { useState } from "react";
import { isProfileImageUrl } from "@/lib/profile-images";

type Props = {
  src: string;
  alt: string;
  fallback?: string;
  cover?: boolean;
  className?: string;
  loading?: "lazy" | "eager";
};

export default function ProfileImage({
  src,
  alt,
  fallback = "",
  cover = false,
  className = "",
  loading = "lazy",
}: Props) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = isProfileImageUrl(src) && failedUrl !== src;

  return (
    <span
      className={`relative flex shrink-0 items-center justify-center
        overflow-hidden bg-surface-muted text-primary ${
          cover ? "rounded-xl" : "rounded-full"
        } ${className}`}
    >
      {showImage ? (
        <Image
          src={src}
          alt={alt}
          fill
          unoptimized
          loading={loading}
          sizes={cover ? "100vw" : "96px"}
          className="object-cover"
          onError={() => setFailedUrl(src)}
        />
      ) : (
        <span aria-hidden="true">{fallback}</span>
      )}
    </span>
  );
}
