import "server-only";

import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const ADMIN_APP_NAME = "chatter-server";

function getAdminApp() {
  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME);

  if (existing) return existing;

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;

  if (!projectId) {
    throw new Error("FIREBASE_ADMIN_PROJECT_ID is missing.");
  }

  return initializeApp(
    {
      credential: applicationDefault(),
      projectId,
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
