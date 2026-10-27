import { deleteDoc, doc, getDoc, getFirestore } from "firebase/firestore";
import { getFirebaseAuth } from "@/lib/firebase";
import { parseReadingHistory } from "@/lib/feed-ranking";

async function historyReference() {
  const auth = getFirebaseAuth();

  await auth.authStateReady();

  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please log in to manage your reading history.");
  }

  return doc(
    getFirestore(auth.app),
    "users",
    user.uid,
    "readingHistory",
    "recent",
  );
}

export async function loadReadingHistory() {
  const reference = await historyReference();
  const snapshot = await getDoc(reference);

  return parseReadingHistory(snapshot.data()?.entries);
}

export async function clearReadingHistory() {
  const reference = await historyReference();
  await deleteDoc(reference);
}
