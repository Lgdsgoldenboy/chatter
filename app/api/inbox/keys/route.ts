import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import type { InboxKeyBackup } from "@/lib/inbox-keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function success(data: unknown) {
  return NextResponse.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
}

function validEncodedValue(
  value: unknown,
  minimumBytes: number,
  maximumBytes: number,
): value is string {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    return false;
  }

  const decoded = Buffer.from(value, "base64url");

  return (
    decoded.length >= minimumBytes &&
    decoded.length <= maximumBytes &&
    decoded.toString("base64url") === value
  );
}

function parseBackup(value: unknown, ownerId: string): InboxKeyBackup {
  if (
    typeof value !== "object" ||
    value === null ||
    !("version" in value) ||
    value.version !== 1 ||
    !("ownerId" in value) ||
    value.ownerId !== ownerId ||
    !("publicKey" in value) ||
    !validEncodedValue(value.publicKey, 32, 32) ||
    !("nonce" in value) ||
    !validEncodedValue(value.nonce, 24, 24) ||
    !("ciphertext" in value) ||
    !validEncodedValue(value.ciphertext, 17, 2048)
  ) {
    throw new ApiError("Invalid encrypted key backup.", 400);
  }

  return {
    version: 1,
    ownerId,
    publicKey: value.publicKey,
    nonce: value.nonce,
    ciphertext: value.ciphertext,
  };
}

export async function GET(request: Request) {
  try {
    const uid = await requireUserId(request);
    const snapshot = await getAdminDb()
      .collection("inboxKeyBackups")
      .doc(uid)
      .get();

    return success({
      backup: snapshot.exists
        ? parseBackup(snapshot.data()?.backup, uid)
        : null,
    });
  } catch (error) {
    return apiErrorResponse(error, "Load inbox key backup");
  }
}

export async function POST(request: Request) {
  try {
    const uid = await requireUserId(request);
    const body = await request.json().catch(() => null);
    const backup = parseBackup(body, uid);

    const db = getAdminDb();
    const reference = db.collection("inboxKeyBackups").doc(uid);

    await db.runTransaction(async (transaction) => {
      const existing = await transaction.get(reference);

      if (existing.exists) {
        const saved = parseBackup(existing.data()?.backup, uid);

        const matches =
          saved.publicKey === backup.publicKey &&
          saved.nonce === backup.nonce &&
          saved.ciphertext === backup.ciphertext;

        if (!matches) {
          throw new ApiError(
            "This account already has messaging keys. Use the existing recovery code.",
            409,
          );
        }

        return;
      }

      transaction.create(reference, {
        backup,
        createdAt: Timestamp.now(),
      });
    });

    return success({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, "Save inbox key backup");
  }
}
