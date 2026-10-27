import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function readPublicKey(
  data: Record<string, unknown> | undefined,
  ownerId: string,
) {
  const backup = data?.backup;

  if (
    typeof backup !== "object" ||
    backup === null ||
    !("ownerId" in backup) ||
    backup.ownerId !== ownerId ||
    !("publicKey" in backup) ||
    typeof backup.publicKey !== "string"
  ) {
    return null;
  }

  const key = Buffer.from(backup.publicKey, "base64url");

  if (key.length !== 32 || key.toString("base64url") !== backup.publicKey) {
    return null;
  }

  return backup.publicKey;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const uid = await requireUserId(request);
    const { id: peerId } = await context.params;

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(peerId) || peerId === uid) {
      throw new ApiError("Choose another person.", 400);
    }

    const db = getAdminDb();

    const [ownBackup, peerBackup, myBlock, theirBlock] = await Promise.all([
      db.doc(`inboxKeyBackups/${uid}`).get(),
      db.doc(`inboxKeyBackups/${peerId}`).get(),
      db.doc(`users/${uid}/blockedUsers/${peerId}`).get(),
      db.doc(`users/${peerId}/blockedUsers/${uid}`).get(),
    ]);

    if (myBlock.exists || theirBlock.exists) {
      throw new ApiError(
        "Key verification is unavailable for this conversation.",
        403,
      );
    }

    const ownKey = readPublicKey(ownBackup.data(), uid);
    const peerKey = readPublicKey(peerBackup.data(), peerId);

    return NextResponse.json(
      {
        own: { ownerId: uid, publicKey: ownKey },
        peer: { ownerId: peerId, publicKey: peerKey },
      },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return apiErrorResponse(error, "Load messaging public keys");
  }
}
