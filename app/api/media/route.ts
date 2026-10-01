import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";

type CloudinaryResource = {
  public_id?: string;
  secure_url?: string;
  bytes?: number | string;
  format?: string;
  created_at?: string;
  resource_type?: string;
};

function userMediaFolder(userId: string) {
  return `chatter/${createHash("sha256").update(userId).digest("hex")}`;
}

export async function GET(request: Request) {
  try {
    const userId = await requireUserId(request);
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind") === "video" ? "video" : "image";
    const cursor = searchParams.get("cursor");
    const folder = userMediaFolder(userId);

    const result = await cloudinary.api.resources({
      type: "upload",
      prefix: `${folder}/`,
      resource_type: kind,
      max_results: 10,
      next_cursor: cursor ?? undefined,
      sort_by: "created_at desc",
    });

    const resources = (result.resources ?? []) as CloudinaryResource[];

    return NextResponse.json(
      {
        items: resources.map((resource: CloudinaryResource) => ({
          publicId: resource.public_id ?? "",
          url: resource.secure_url ?? "",
          bytes: Number(resource.bytes ?? 0),
          format: String(resource.format ?? ""),
          createdAt: resource.created_at ?? new Date().toISOString(),
          kind: resource.resource_type === "video" ? "video" : "image",
        })),
        nextCursor: result.next_cursor ?? null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "Media listing failed:");
  }
}

export async function DELETE(request: Request) {
  try {
    const userId = await requireUserId(request);
    const body = await request.json().catch(() => null);

    if (!body || typeof body.publicId !== "string" || !body.publicId.trim()) {
      throw new ApiError("Select a file to delete.", 400);
    }

    if (body.kind !== "image" && body.kind !== "video") {
      throw new ApiError("Choose an image or video.", 400);
    }

    const publicId = body.publicId;
    const folder = userMediaFolder(userId);

    if (!publicId.startsWith(`${folder}/`)) {
      throw new ApiError("This file does not belong to your account.", 403);
    }

    const profileSnapshot = await getAdminDb()
      .collection("users")
      .doc(userId)
      .get();

    const profile = profileSnapshot.data();
    const usedOnProfile = [profile?.avatarUrl, profile?.coverUrl].some(
      (value) => typeof value === "string" && value.includes(`/${publicId}.`),
    );

    if (usedOnProfile) {
      throw new ApiError(
        "This image is used on your profile. Remove or replace it in Settings and save before deleting the file.",
        409,
      );
    }

    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: body.kind === "video" ? "video" : "image",
    });

    if (result.result !== "ok" && result.result !== "not_found") {
      throw new ApiError("This file could not be deleted.", 500);
    }

    return NextResponse.json(
      { ok: true, result: result.result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "Media deletion failed:");
  }
}
