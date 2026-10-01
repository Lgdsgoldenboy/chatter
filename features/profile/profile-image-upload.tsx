"use client";

import { useRef, useState } from "react";
import ProfileImage from "@/components/ui/profile-image";
import { getFirebaseAuth } from "@/lib/firebase";
import { isProfileImageUrl } from "@/lib/profile-images";

type Props = {
  label: string;
  value: string;
  cover?: boolean;
  disabled: boolean;
  onChange: (url: string) => void;
  onBusyChange: (busy: boolean) => void;
};

export default function ProfileImageUpload({
  label,
  value,
  cover = false,
  disabled,
  onChange,
  onBusyChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    if (!file || disabled || busyRef.current) return;

    setError("");

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG, or WebP image.");
      return;
    }

    if (!file.size || file.size > 5 * 1024 * 1024) {
      setError("Choose an image no larger than 5 MB.");
      return;
    }

    busyRef.current = true;
    setUploading(true);
    onBusyChange(true);

    try {
      const auth = getFirebaseAuth();
      await auth.authStateReady();

      const user = auth.currentUser;

      if (!user) throw new Error("Please log in before uploading.");

      const token = await user.getIdToken();

      const authorizationResponse = await fetch("/api/media/sign", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ kind: "image" }),
      });

      const authorization = await authorizationResponse.json();

      if (!authorizationResponse.ok) {
        throw new Error(
          authorization.error || "Couldn’t authorize this upload.",
        );
      }

      const data = new FormData();
      data.append("file", file);
      data.append("api_key", authorization.apiKey);
      data.append("signature", authorization.signature);

      for (const [key, value] of Object.entries(authorization.params)) {
        data.append(key, String(value));
      }

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(
          authorization.cloudName,
        )}/image/upload`,
        {
          method: "POST",
          body: data,
          signal: AbortSignal.timeout(120000),
        },
      );

      const result = await response.json();

      if (!response.ok || !isProfileImageUrl(result.secure_url)) {
        throw new Error("Couldn’t upload this image. Please try again.");
      }

      if (auth.currentUser?.uid !== user.uid) {
        throw new Error("Your account changed. Refresh before continuing.");
      }

      onChange(result.secure_url);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Couldn’t upload this image.",
      );
    } finally {
      busyRef.current = false;
      setUploading(false);
      onBusyChange(false);
    }
  }

  return (
    <section className="rounded-xl border border-border p-5">
      <h2 className="text-xl">{label}</h2>

      <ProfileImage
        src={value}
        alt={`${label} preview`}
        cover={cover}
        fallback={cover ? "Your cover image" : "Photo"}
        className={cover ? "mt-4 aspect-[3/1] w-full" : "mt-4 size-24 text-sm"}
      />

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}
          className="button-secondary"
        >
          {uploading ? "Uploading…" : value ? "Replace image" : "Upload image"}
        </button>

        {value && (
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => {
              onChange("");
              setError("");
            }}
            className="button-secondary"
          >
            Remove image
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void upload(file);
        }}
      />

      <p className="mt-3 text-sm text-muted">
        {cover
          ? "Use a wide image, ideally 1500 × 500 pixels."
          : "Use a square image, ideally 400 × 400 pixels."}{" "}
        JPG, PNG, or WebP, up to 5 MB. Save changes to apply.
      </p>

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
