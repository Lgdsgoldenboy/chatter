import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { v2 as cloudinary } from "cloudinary";

const apply = process.argv.includes("--apply");
if (!getApps().length) initializeApp({ credential: applicationDefault() });
const db = getFirestore();
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});
try {
  if (
    apply &&
    (!process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET)
  )
    throw new Error("Cloudinary is not configured.");
  const batch = await db
    .collection("inboxMedia")
    .where("cleanupAt", "<=", Timestamp.now())
    .orderBy("cleanupAt")
    .limit(100)
    .get();
  console.log(
    `Mode: ${apply ? "DELETE" : "PREVIEW"}. Due records: ${batch.size}`,
  );
  let removed = 0;
  for (const snapshot of batch.docs) {
    const data = snapshot.data();
    if (
      !/^chatter-inbox\/[a-f0-9]{64}\/[a-f0-9-]{36}\.bin$/i.test(
        data.publicId ?? "",
      ) ||
      !["pending", "consumed", "deleting"].includes(data.state)
    ) {
      console.log(`Skipped ${snapshot.id}`);
      continue;
    }
    if (!apply) {
      console.log(`Would delete expired media ${snapshot.id}`);
      continue;
    }
    const claimed = await db.runTransaction(async (tx) => {
      const current = (await tx.get(snapshot.ref)).data();
      if (
        !current ||
        !["pending", "consumed", "deleting"].includes(current.state) ||
        !(current.cleanupAt?.toMillis() <= Date.now()) ||
        current.publicId !== data.publicId
      )
        return false;
      // Send transactions require pending state: claiming prevents a new link.
      tx.update(snapshot.ref, { state: "deleting" });
      return true;
    });
    if (!claimed) continue;
    try {
      const result = await cloudinary.uploader.destroy(data.publicId, {
        resource_type: "raw",
        type: "authenticated",
        invalidate: true,
      });
      if (!["ok", "not_found"].includes(result.result))
        throw new Error("Provider deletion failed.");
      // Keep a tombstone so an old ID/signature cannot be reserved again.
      await snapshot.ref.update({
        state: "deleted",
        cleanupAt: FieldValue.delete(),
        deletedAt: Timestamp.now(),
      });
      removed++;
      console.log(`Deleted media ${snapshot.id}`);
    } catch {
      console.error(
        `Could not delete ${snapshot.id}; it remains due for retry.`,
      );
      process.exitCode = 1;
    }
  }
  console.log(`${removed} deleted. Rerun if the batch contained 100 records.`);
} catch (error) {
  console.error(
    "Cleanup failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
}
