import "server-only";

import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const ADMIN_APP_NAME = "chatter-server";

function getAdminApp() {
  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME);

  if (existing) return existing;

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL?.trim();
  const rawPrivateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

  if (!projectId) {
    throw new Error("FIREBASE_ADMIN_PROJECT_ID is missing.");
  }

  if (clientEmail || rawPrivateKey) {
    if (!clientEmail || !rawPrivateKey) {
      throw new Error(
        "Set both FIREBASE_ADMIN_CLIENT_EMAIL and FIREBASE_ADMIN_PRIVATE_KEY.",
      );
    }

    const privateKey = rawPrivateKey.replace(/\\n/g, "\n").trim();

    return initializeApp(
      {
        projectId,
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      },
      ADMIN_APP_NAME,
    );
  }

  return initializeApp(
    {
      projectId,
      credential: applicationDefault(),
    },
    ADMIN_APP_NAME,
  );
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getAdminDb() {
  return getFirestore(getAdminApp());
}
