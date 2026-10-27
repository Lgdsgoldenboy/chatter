import { sendPasswordResetEmail, updateProfile } from "firebase/auth";
import {
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getFirebaseAuth } from "@/lib/firebase";
import { isProfileImageUrl, validateProfileImage } from "@/lib/profile-images";
import { storyCategories } from "@/lib/stories";
import type { StoryCategory } from "@/lib/stories";

export type ProfileDetails = {
  displayName: string;
  bio: string;
  location: string;
  website: string;
  interests: StoryCategory[];
  avatarUrl: string;
  coverUrl: string;
};

export type MyProfile = {
  details: ProfileDetails;
  email: string;
};

async function profileContext() {
  const auth = getFirebaseAuth();

  await auth.authStateReady();

  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please log in to manage your profile.");
  }

  return {
    auth,
    user,
    db: getFirestore(auth.app),
  };
}

export async function loadMyProfile(): Promise<MyProfile> {
  const { db, user } = await profileContext();
  const snapshot = await getDoc(doc(db, "users", user.uid));
  const data = snapshot.exists() ? snapshot.data() : {};

  return {
    details: {
      displayName: data.displayName ?? user.displayName ?? "",
      bio: data.bio ?? "",
      location: data.location ?? "",
      website: data.website ?? "",
      interests: storyCategories.filter(
        (category) =>
          Array.isArray(data.interests) && data.interests.includes(category),
      ),
      avatarUrl: isProfileImageUrl(data.avatarUrl) ? data.avatarUrl : "",
      coverUrl: isProfileImageUrl(data.coverUrl) ? data.coverUrl : "",
    },
    email: user.email ?? "",
  };
}

function validateProfile(input: ProfileDetails): ProfileDetails {
  if (
    !Array.isArray(input.interests) ||
    input.interests.length > storyCategories.length ||
    input.interests.some((interest) => !storyCategories.includes(interest))
  ) {
    throw new Error("Choose interests from the available categories.");
  }

  const details = {
    displayName: input.displayName.trim(),
    bio: input.bio.trim(),
    location: input.location.trim(),
    website: input.website.trim(),
    interests: storyCategories.filter((category) =>
      input.interests.includes(category),
    ),
    avatarUrl: validateProfileImage(input.avatarUrl),
    coverUrl: validateProfileImage(input.coverUrl),
  };

  if (details.displayName.length < 2 || details.displayName.length > 80) {
    throw new Error("Your name must contain 2–80 characters.");
  }

  if (details.bio.length > 300) {
    throw new Error("Keep your bio within 300 characters.");
  }

  if (details.location.length > 100) {
    throw new Error("Keep your location within 100 characters.");
  }

  if (details.website) {
    let url: URL;

    try {
      url = new URL(details.website);
    } catch {
      throw new Error(
        "Enter a complete website address, starting with https://.",
      );
    }

    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      throw new Error("Enter a valid HTTP or HTTPS website address.");
    }

    details.website = url.href;

    if (details.website.length > 200) {
      throw new Error("Keep your website address within 200 characters.");
    }
  }

  return details;
}

export async function saveMyProfile(input: ProfileDetails) {
  const details = validateProfile(input);
  const { db, user } = await profileContext();

  await setDoc(doc(db, "users", user.uid), {
    ...details,
    updatedAt: serverTimestamp(),
  });

  // Firestore and Authentication are separate services.
  // Report partial success accurately if only synchronization fails.
  try {
    await updateProfile(user, {
      displayName: details.displayName,
    });

    return { details, nameSynced: true };
  } catch (error) {
    console.error("Authentication name sync failed:", error);
    return { details, nameSynced: false };
  }
}

export async function sendMyPasswordReset() {
  const { auth, user } = await profileContext();

  if (!user.email) {
    throw new Error("Your account has no email address.");
  }

  await sendPasswordResetEmail(auth, user.email);
}
