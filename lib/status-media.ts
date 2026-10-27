import "server-only";

import { createHash } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { ApiError } from "@/lib/api-auth";

export type StoredStatusMedia = {
  publicId: string;
  kind: "image" | "video";
  format: string;
};

function cloudinaryOptions() {
  const cloud_name = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const api_key = process.env.CLOUDINARY_API_KEY?.trim();
  const api_secret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloud_name || !api_key || !api_secret) {
    throw new ApiError("Media has not been configured.", 503);
  }

  return { cloud_name, api_key, api_secret };
}

export async function verifyStatusMedia(
  userId: string,
  value: unknown,
): Promise<StoredStatusMedia | null> {
  if (value === null || value === undefined) return null;

  if (
    typeof value !== "object" ||
    !("publicId" in value) ||
    typeof value.publicId !== "string" ||
    !("kind" in value) ||
    (value.kind !== "image" && value.kind !== "video")
  ) {
    throw new ApiError("Invalid status attachment.", 400);
  }

  const owner = createHash("sha256").update(userId).digest("hex");
  const prefix = `chatter-status/${owner}/`;
  const publicId = value.publicId;
  const kind = value.kind;

  if (
    !publicId.startsWith(prefix) ||
    !/^[a-f0-9-]{36}$/.test(publicId.slice(prefix.length))
  ) {
    throw new ApiError("This attachment does not belong to you.", 403);
  }

  const resource = await cloudinary.api.resource(publicId, {
    ...cloudinaryOptions(),
    resource_type: kind,
    type: "authenticated",
  });

  const allowedFormats =
    kind === "image" ? ["jpg", "jpeg", "png", "webp"] : ["mp4", "webm"];

  const maximumBytes = kind === "image" ? 5 * 1024 * 1024 : 25 * 1024 * 1024;

  if (
    resource.public_id !== publicId ||
    resource.resource_type !== kind ||
    resource.type !== "authenticated" ||
    typeof resource.format !== "string" ||
    !allowedFormats.includes(resource.format) ||
    typeof resource.bytes !== "number" ||
    resource.bytes <= 0 ||
    resource.bytes > maximumBytes
  ) {
    throw new ApiError(
      "The attachment is invalid or exceeds the upload size limit.",
      400,
    );
  }

  return {
    publicId,
    kind,
    format: resource.format,
  };
}

export function statusMediaDelivery(
  media: StoredStatusMedia,
  statusExpiresAt: number,
) {
  // Never issue a link lasting beyond the status itself.
  const expiresAt = Math.min(
    Math.floor(statusExpiresAt / 1000),
    Math.floor(Date.now() / 1000) + 90,
  );

  const url = cloudinary.utils.private_download_url(
    media.publicId,
    media.format,
    {
      ...cloudinaryOptions(),
      resource_type: media.kind,
      type: "authenticated",
      attachment: false,
      expires_at: expiresAt,
    },
  );

  return {
    kind: media.kind,
    url,
    urlExpiresAt: new Date(expiresAt * 1000).toISOString(),
  };
}
