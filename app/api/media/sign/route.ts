import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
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

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      throw new ApiError("Media uploads have not been configured.", 503);
    }

    // A server-controlled daily allowance for upload authorizations.
    const owner = createHash("sha256").update(userId).digest("hex");
    const day = new Date().toISOString().slice(0, 10);
    const quotaRef = getAdminDb()
      .collection("mediaUploadLimits")
      .doc(`${owner}_${day}`);

    await getAdminDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(quotaRef);
      const count = Number(snapshot.data()?.count ?? 0);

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

    const params = {
      timestamp: Math.floor(Date.now() / 1000),
      public_id: `chatter/${owner}/${randomUUID()}`,
      overwrite: false,
      allowed_formats: body.kind === "image" ? "jpg,jpeg,png,webp" : "mp4,webm",
    };

    const signature = cloudinary.utils.api_sign_request(params, apiSecret);

    return NextResponse.json(
      {
        cloudName,
        apiKey,
        signature,
        params,
        resourceType: body.kind,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "Media authorization failed:");
  }
}
