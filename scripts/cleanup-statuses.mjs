import { createHash } from "node:crypto";
import {
  applicationDefault,
  cert,
  deleteApp,
  initializeApp,
} from "firebase-admin/app";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { v2 as cloudinary } from "cloudinary";

const apply = process.argv.includes("--apply");

function required(name) {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

function lifecycleReference(db, publicId) {
  const id = createHash("sha256").update(publicId).digest("hex");

  return db.collection("statusMediaLifecycle").doc(id);
}

async function claimMediaForCleanup(db, media, ownerId, cutoff) {
  const lifecycleRef = lifecycleReference(db, media.publicId);

  const referencesQuery = db
    .collectionGroup("statuses")
    .where("media.publicId", "==", media.publicId);

  return db.runTransaction(async (transaction) => {
    const [lifecycleSnapshot, references] = await Promise.all([
      transaction.get(lifecycleRef),
      transaction.get(referencesQuery),
    ]);

    const lifecycle = lifecycleSnapshot.data();

    if (
      lifecycleSnapshot.exists &&
      (lifecycle?.ownerId !== ownerId ||
        lifecycle?.publicId !== media.publicId ||
        lifecycle?.kind !== media.kind ||
        !["active", "deleting", "deleted"].includes(lifecycle?.state))
    ) {
      throw new Error(`Invalid media lifecycle record: ${media.publicId}`);
    }

    const hasActiveOrUnclearReference = references.docs.some((reference) => {
      const status = reference.data();

      return (
        !(status.expiresAt instanceof Timestamp) ||
        status.expiresAt.toMillis() > cutoff.toMillis()
      );
    });

    if (hasActiveOrUnclearReference) {
      if (lifecycle?.state === "deleting" || lifecycle?.state === "deleted") {
        throw new Error(
          `Cleanup stopped: active reference found for claimed media ${media.publicId}`,
        );
      }

      return false;
    }

    if (apply && lifecycle?.state !== "deleted") {
      transaction.set(
        lifecycleRef,
        {
          ownerId,
          publicId: media.publicId,
          kind: media.kind,
          state: "deleting",
          updatedAt: Timestamp.now(),
        },
        { merge: true },
      );
    }

    return true;
  });
}

async function cleanupAbandonedUploads(db) {
  const cutoff = Timestamp.now();

  const candidates = await db
    .collection("statusMediaLifecycle")
    .where("orphanEligibleAt", "<=", cutoff)
    .orderBy("orphanEligibleAt")
    .limit(100)
    .get();

  console.log(`Upload records to check: ${candidates.size}`);

  for (const document of candidates.docs) {
    const data = document.data();

    if (
      typeof data.ownerId !== "string" ||
      typeof data.publicId !== "string" ||
      !["image", "video"].includes(data.kind) ||
      !["active", "deleting", "deleted"].includes(data.state)
    ) {
      console.log(`SKIP invalid upload record: ${document.id}`);
      continue;
    }

    const ownerHash = createHash("sha256").update(data.ownerId).digest("hex");

    const prefix = `chatter-status/${ownerHash}/`;
    const expectedId = createHash("sha256").update(data.publicId).digest("hex");

    if (
      document.id !== expectedId ||
      !data.publicId.startsWith(prefix) ||
      !/^[a-f0-9-]{36}$/.test(data.publicId.slice(prefix.length))
    ) {
      console.log(`SKIP ownership mismatch: ${document.id}`);
      continue;
    }

    const media = {
      publicId: data.publicId,
      kind: data.kind,
    };

    const canDelete = await claimMediaForCleanup(
      db,
      media,
      data.ownerId,
      cutoff,
    );

    if (!canDelete) {
      console.log(`KEEP ACTIVE MEDIA: ${data.publicId}`);

      if (apply) {
        await db.runTransaction(async (transaction) => {
          const current = await transaction.get(document.ref);

          if (current.data()?.state === "active") {
            transaction.update(document.ref, {
              orphanEligibleAt: Timestamp.fromMillis(
                Date.now() + 24 * 60 * 60 * 1000,
              ),
            });
          }
        });
      }

      continue;
    }

    console.log(`DELETE UNUSED MEDIA: ${data.publicId}`);

    if (!apply) continue;

    const result = await cloudinary.uploader.destroy(data.publicId, {
      resource_type: data.kind,
      type: "authenticated",
      invalidate: true,
    });

    if (!["ok", "not_found"].includes(result.result)) {
      throw new Error(`Could not delete unused media: ${data.publicId}`);
    }

    await document.ref.update({
      state: "deleted",
      deletedAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      orphanEligibleAt: FieldValue.delete(),
    });
  }

  if (candidates.size === 100) {
    console.log("More upload records may remain. Run cleanup again.");
  }
}

function credential() {
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(
    /\\n/g,
    "\n",
  ).trim();

  if (clientEmail || privateKey) {
    if (!clientEmail || !privateKey) {
      throw new Error(
        "Set both FIREBASE_ADMIN_CLIENT_EMAIL and FIREBASE_ADMIN_PRIVATE_KEY.",
      );
    }

    return cert({
      projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
      clientEmail,
      privateKey,
    });
  }

  return applicationDefault();
}

async function main() {
  const app = initializeApp(
    {
      projectId: required("FIREBASE_ADMIN_PROJECT_ID"),
      credential: credential(),
    },
    "chatter-status-cleanup",
  );

  try {
    const db = getFirestore(app);

    cloudinary.config({
      cloud_name: required("CLOUDINARY_CLOUD_NAME"),
      api_key: required("CLOUDINARY_API_KEY"),
      api_secret: required("CLOUDINARY_API_SECRET"),
      secure: true,
    });

    const cutoff = Timestamp.now();

    const expired = await db
      .collectionGroup("statuses")
      .where("expiresAt", "<=", cutoff)
      .orderBy("expiresAt")
      .limit(100)
      .get();

    console.log(apply ? "Mode: DELETE" : "Mode: PREVIEW");
    console.log(`Expired records in this batch: ${expired.size}`);

    let processed = 0;
    let skipped = 0;

    for (const document of expired.docs) {
      const path = document.ref.path.split("/");

      if (path.length !== 4 || path[0] !== "users" || path[2] !== "statuses") {
        console.log(`SKIP unexpected path: ${document.ref.path}`);
        skipped += 1;
        continue;
      }

      const data = document.data();
      const userId = path[1];

      if (
        data.authorId !== userId ||
        !(data.expiresAt instanceof Timestamp) ||
        data.expiresAt.toMillis() > cutoff.toMillis()
      ) {
        console.log(`SKIP invalid record: ${document.ref.path}`);
        skipped += 1;
        continue;
      }

      const media = data.media;
      let canDeleteMedia = false;

      if (media != null) {
        const owner = createHash("sha256").update(userId).digest("hex");

        const prefix = `chatter-status/${owner}/`;

        if (
          typeof media.publicId !== "string" ||
          !media.publicId.startsWith(prefix) ||
          !/^[a-f0-9-]{36}$/.test(media.publicId.slice(prefix.length)) ||
          !["image", "video"].includes(media.kind)
        ) {
          console.log(`SKIP invalid media: ${document.ref.path}`);
          skipped += 1;
          continue;
        }

        canDeleteMedia = await claimMediaForCleanup(db, media, userId, cutoff);

        console.log(
          `${canDeleteMedia ? "DELETE MEDIA" : "KEEP SHARED MEDIA"}: ${media.publicId}`,
        );
      }

      console.log(`DELETE STATUS AND ACTIVITY: ${document.ref.path}`);

      if (apply) {
        if (media && canDeleteMedia) {
          const result = await cloudinary.uploader.destroy(media.publicId, {
            resource_type: media.kind,
            type: "authenticated",
            invalidate: true,
          });

          if (!["ok", "not_found"].includes(result.result)) {
            throw new Error(`Cloudinary could not delete ${media.publicId}`);
          }

          await lifecycleReference(db, media.publicId).set(
            {
              state: "deleted",
              deletedAt: Timestamp.now(),
              updatedAt: Timestamp.now(),
              orphanEligibleAt: FieldValue.delete(),
            },
            { merge: true },
          );
        }

        // Remove children first. If interrupted, the parent remains available
        // to the next cleanup run. API writes already reject expired statuses.
        for (const name of ["views", "comments", "commentLimits"]) {
          await db.recursiveDelete(document.ref.collection(name));
        }

        await document.ref.delete({
          lastUpdateTime: document.updateTime,
        });
      }

      processed += 1;
    }

    console.log(
      `${apply ? "Deleted" : "Would delete"} ${processed} expired status records.`,
    );
    console.log(`Skipped: ${skipped}`);

    if (expired.size === 100) {
      console.log("More records may remain. Run again after this batch.");
    }

    await cleanupAbandonedUploads(db);
  } finally {
    await deleteApp(app);
  }
}

main().catch((error) => {
  console.error(
    "Cleanup failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});
