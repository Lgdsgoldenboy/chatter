"use client";

import { getFirebaseAuth } from "@/lib/firebase";
import { authenticatedRequest } from "@/lib/inbox-client";

export type StatusMedia = {
  publicId: string;
  kind: "image" | "video";
};

type UploadAuthorization = {
  cloudName: string;
  apiKey: string;
  signature: string;
  resourceType: "image" | "video";
  params: {
    timestamp: number;
    public_id: string;
    overwrite: boolean;
    allowed_formats: string;
    type: "authenticated";
  };
};

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VIDEO_TYPES = ["video/mp4", "video/webm"];

export async function uploadStatusMedia(file: File): Promise<StatusMedia> {
  const kind = IMAGE_TYPES.includes(file.type)
    ? "image"
    : VIDEO_TYPES.includes(file.type)
      ? "video"
      : null;

  if (!kind) {
    throw new Error("Choose a JPG, PNG, WebP, MP4, or WebM file.");
  }

  const maximumBytes = kind === "image" ? 5 * 1024 * 1024 : 25 * 1024 * 1024;

  if (file.size === 0 || file.size > maximumBytes) {
    throw new Error(
      kind === "image"
        ? "Choose an image up to 5 MB."
        : "Choose a video up to 25 MB.",
    );
  }

  const auth = getFirebaseAuth();
  await auth.authStateReady();

  const userId = auth.currentUser?.uid;

  if (!userId) {
    throw new Error("Please log in to upload a status.");
  }

  const authorization = await authenticatedRequest<UploadAuthorization>(
    "/api/media/sign",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        purpose: "status",
      }),
    },
  );

  if (
    authorization.params.type !== "authenticated" ||
    authorization.resourceType !== kind
  ) {
    throw new Error("Protected uploads are not configured correctly.");
  }

  if (auth.currentUser?.uid !== userId) {
    throw new Error("Your account changed. Please try again.");
  }

  const form = new FormData();
  form.append("file", file);
  form.append("api_key", authorization.apiKey);
  form.append("signature", authorization.signature);

  for (const [key, value] of Object.entries(authorization.params)) {
    form.append(key, String(value));
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 120_000);

  try {
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        authorization.cloudName,
      )}/${kind}/upload`,
      {
        method: "POST",
        body: form,
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      throw new Error("The upload failed. Please try again.");
    }

    const result = (await response.json()) as {
      public_id?: string;
      resource_type?: string;
      type?: string;
    };

    if (
      result.public_id !== authorization.params.public_id ||
      result.resource_type !== kind ||
      result.type !== "authenticated"
    ) {
      throw new Error("The protected upload could not be verified.");
    }

    if (auth.currentUser?.uid !== userId) {
      throw new Error("Your account changed. Please try again.");
    }

    return {
      publicId: result.public_id,
      kind,
    };
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("The upload timed out. Please try again.");
    }

    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}
