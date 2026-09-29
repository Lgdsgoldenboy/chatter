import {
  applicationDefault,
  deleteApp,
  initializeApp,
} from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

async function main() {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;

  if (!projectId || !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error(
      "Add FIREBASE_ADMIN_PROJECT_ID and GOOGLE_APPLICATION_CREDENTIALS to .env.local.",
    );
  }

  const app = initializeApp({
    credential: applicationDefault(),
    projectId,
  });

  const db = getFirestore(app);

  try {
    // Check access without printing any story content.
    await db.collection("stories").limit(1).get();

    console.log("Firebase Admin connection successful.");
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
}

main().catch((error) => {
  console.error(
    "Firebase Admin connection failed:",
    error instanceof Error ? error.message : "Unknown error",
  );

  process.exitCode = 1;
});
