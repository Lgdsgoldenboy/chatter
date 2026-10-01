"use client";

import { useRef, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";

type MediaKind = "image" | "video";

type Props = {
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onInsert: (markdown: string) => void;
};

type UploadAuthorization = {
  cloudName: string;
  apiKey: string;
  signature: string;
  params: Record<string, string | number | boolean>;
  resourceType: MediaKind;
};

const allowedTypes = {
  image: ["image/jpeg", "image/png", "image/webp"],
  video: ["video/mp4", "video/webm"],
};

function uploadFile(
  authorization: UploadAuthorization,
  file: File,
  onProgress: (value: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const data = new FormData();

    data.append("file", file);
    data.append("api_key", authorization.apiKey);
    data.append("signature", authorization.signature);

    for (const [key, value] of Object.entries(authorization.params)) {
      data.append(key, String(value));
    }

    const xhr = new XMLHttpRequest();

    xhr.open(
      "POST",
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        authorization.cloudName,
      )}/${authorization.resourceType}/upload`,
    );

    xhr.timeout = 180000;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onerror = () =>
      reject(new Error("Upload failed. Check your connection."));
    xhr.ontimeout = () =>
      reject(new Error("The upload took too long. Try a smaller file."));

    xhr.onload = () => {
      try {
        const result = JSON.parse(xhr.responseText);

        if (xhr.status < 200 || xhr.status >= 300) {
          throw new Error(
            "Cloudinary couldn’t upload this file. Please retry.",
          );
        }

        if (
          typeof result.secure_url !== "string" ||
          !result.secure_url.startsWith("https://res.cloudinary.com/")
        ) {
          throw new Error("The upload returned an invalid media URL.");
        }

        resolve(result.secure_url);
      } catch (error) {
        reject(
          error instanceof Error
            ? error
            : new Error("Couldn’t read the upload response."),
        );
      }
    };

    xhr.send(data);
  });
}

export default function MediaUpload({
  disabled,
  onBusyChange,
  onInsert,
}: Props) {
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  async function handleFile(file: File | undefined, kind: MediaKind) {
    if (!file || disabled || busyRef.current) return;

    setError("");

    const maximum = kind === "image" ? 5 * 1024 * 1024 : 25 * 1024 * 1024;

    if (!allowedTypes[kind].includes(file.type)) {
      setError(
        kind === "image"
          ? "Choose a JPG, PNG, or WebP image."
          : "Choose an MP4 or WebM video.",
      );
      return;
    }

    if (!file.size || file.size > maximum) {
      setError(
        kind === "image"
          ? "Choose an image smaller than 5 MB."
          : "Choose a video smaller than 25 MB.",
      );
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setProgress(0);
    onBusyChange(true);

    try {
      const auth = getFirebaseAuth();
      await auth.authStateReady();

      const user = auth.currentUser;

      if (!user) throw new Error("Please log in before uploading.");

      const token = await user.getIdToken();

      const response = await fetch("/api/media/sign", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ kind }),
      });

      const authorization = await response.json();

      if (!response.ok) {
        throw new Error(
          authorization.error || "Couldn’t authorize the upload.",
        );
      }

      const url = await uploadFile(authorization, file, setProgress);

      if (auth.currentUser?.uid !== user.uid) {
        throw new Error("Your account changed. Refresh before continuing.");
      }

      onInsert(
        kind === "image"
          ? `\n\n![Describe your image](${url})\n\n`
          : `\n\n[Watch video](${url})\n\n`,
      );
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Couldn’t upload your file.",
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="mt-6 rounded-md border border-border p-4">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => imageInput.current?.click()}
          className="button-secondary"
        >
          Upload image
        </button>

        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => videoInput.current?.click()}
          className="button-secondary"
        >
          Upload video
        </button>
      </div>

      <input
        ref={imageInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void handleFile(file, "image");
        }}
      />

      <input
        ref={videoInput}
        type="file"
        accept="video/mp4,video/webm"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void handleFile(file, "video");
        }}
      />

      <p className="mt-3 text-sm text-muted">
        JPG, PNG, WebP up to 5 MB. MP4 or WebM up to 25 MB. Uploaded media is
        accessible to anyone with its link.
      </p>

      {busy && (
        <p role="status" className="mt-3 text-sm text-muted">
          {progress === 100
            ? "Processing your upload…"
            : `Uploading… ${progress}%`}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
