import "server-only";
import { createHash } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { ApiError } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { validMediaId } from "./inbox-media-content";

export function inboxCloudinary() {
  const cloud_name = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const api_key = process.env.CLOUDINARY_API_KEY?.trim();
  const api_secret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloud_name || !api_key || !api_secret)
    throw new ApiError("Media uploads have not been configured.", 503);
  cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
  return {
    client: cloudinary,
    cloudName: cloud_name,
    apiKey: api_key,
    apiSecret: api_secret,
  };
}
export function inboxConversationId(a: string, b: string) {
  return createHash("sha256")
    .update(JSON.stringify([a, b].sort()))
    .digest("hex");
}
export function inboxPublicId(uid: string, id: string) {
  return `chatter-inbox/${createHash("sha256").update(uid).digest("hex")}/${id}.bin`;
}
export async function verifyPendingMedia(
  id: string,
  senderId: string,
  recipientId: string,
  viewOnce: boolean,
) {
  if (!validMediaId(id)) throw new ApiError("Invalid attachment.", 400);
  const data = (await getAdminDb().doc(`inboxMedia/${id}`).get()).data();
  if (
    !data ||
    data.senderId !== senderId ||
    data.recipientId !== recipientId ||
    data.viewOnce !== viewOnce ||
    data.publicId !== inboxPublicId(senderId, id)
  )
    throw new ApiError("This attachment does not belong to this message.", 403);
  // Identical send retries must succeed even after view-once cleanup.
  if (
    data.state === "attached" ||
    data.state === "consumed" ||
    data.state === "deleting" ||
    data.state === "deleted"
  )
    return;
  if (data.state !== "pending" || data.cleanupAt?.toMillis() <= Date.now())
    throw new ApiError(
      "The upload expired. Remove the attachment and select it again.",
      410,
    );
  const { client } = inboxCloudinary();
  const resource = await client.api.resource(data.publicId, {
    resource_type: "raw",
    type: "authenticated",
  });
  if (
    resource.public_id !== data.publicId ||
    resource.resource_type !== "raw" ||
    resource.type !== "authenticated" ||
    Number(resource.bytes) !== data.bytes
  )
    throw new ApiError(
      "The uploaded file size or identity does not match.",
      400,
    );
}
