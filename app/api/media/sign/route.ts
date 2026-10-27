import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { v2 as cloudinary } from "cloudinary";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const userId = await requireUserId(request);
    const body = await request.json().catch(() => null);

    if (body?.kind !== "image" && body?.kind !== "video") {
      throw new ApiError("Choose an image or video.", 400);
    }

    const purpose = body.purpose ?? "story";

    if (purpose !== "story" && purpose !== "status") {
      throw new ApiError("Invalid upload purpose.", 400);
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

    if (!cloudName || !apiKey || !apiSecret) {
      throw new ApiError("Media uploads have not been configured.", 503);
    }

    const owner = createHash("sha256").update(userId).digest("hex");
    const day = new Date().toISOString().slice(0, 10);

    const quotaRef = getAdminDb()
      .collection("mediaUploadLimits")
      .doc(`${owner}_${day}`);

    // Status and regular uploads share the same daily allowance.
    await getAdminDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(quotaRef);
      const storedCount = snapshot.data()?.count;
      const count =
        typeof storedCount === "number" &&
        Number.isInteger(storedCount) &&
        storedCount >= 0
          ? storedCount
          : 0;

      if (count >= 20) {
        throw new ApiError(
          "You’ve reached today’s upload allowance. Try again tomorrow.",
          429,
        );
      }

      transaction.set(quotaRef, {
        count: count + 1,
        updatedAt: new Date(),
      });
    });

    const isStatus = purpose === "status";

    const params = {
      timestamp: Math.floor(Date.now() / 1000),
      public_id: `${
        isStatus ? "chatter-status" : "chatter"
      }/${owner}/${randomUUID()}`,
      overwrite: false,
      allowed_formats: body.kind === "image" ? "jpg,jpeg,png,webp" : "mp4,webm",
      ...(isStatus ? { type: "authenticated" } : {}),
    };

    if (isStatus) {
      const mediaId = createHash("sha256")
        .update(params.public_id)
        .digest("hex");

      const now = Date.now();

      await getAdminDb()
        .collection("statusMediaLifecycle")
        .doc(mediaId)
        .create({
          ownerId: userId,
          publicId: params.public_id,
          kind: body.kind,
          state: "active",
          createdAt: Timestamp.fromMillis(now),
          updatedAt: Timestamp.fromMillis(now),
          orphanEligibleAt: Timestamp.fromMillis(now + 24 * 60 * 60 * 1000),
        });
    }

    const signature = cloudinary.utils.api_sign_request(params, apiSecret);

    return NextResponse.json(
      {
        cloudName,
        apiKey,
        signature,
        params,
        resourceType: body.kind,
      },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return apiErrorResponse(error, "Media authorization failed:");
  }
}
