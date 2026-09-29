"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FirebaseError } from "firebase/app";
import {
  FacebookAuthProvider,
  GoogleAuthProvider,
  signInWithPopup,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";

type ProviderName = "google" | "facebook";

type SocialAuthButtonsProps = {
  disabled?: boolean;
  onPendingChange: (pending: boolean) => void;
};

function socialError(error: unknown): string {
  if (!(error instanceof FirebaseError)) {
    return "We couldn’t sign you in. Please try again.";
  }

  switch (error.code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in was cancelled. You can try again.";

    case "auth/popup-blocked":
      return "Your browser blocked the sign-in window. Allow popups for this site and try again.";

    case "auth/account-exists-with-different-credential":
      return "An account already exists with another sign-in method. Please use the method you originally used.";

    case "auth/network-request-failed":
      return "Check your internet connection and try again.";

    case "auth/too-many-requests":
      return "Too many attempts. Please wait before trying again.";

    case "auth/operation-not-allowed":
      return "This sign-in method is currently unavailable.";

    case "auth/unauthorized-domain":
      return "Social sign-in isn’t configured for this website address yet.";

    case "auth/user-disabled":
      return "This account is unavailable.";

    default:
      return "We couldn’t sign you in. Please try again.";
  }
}

export default function SocialAuthButtons({
  disabled = false,
  onPendingChange,
}: SocialAuthButtonsProps) {
  const router = useRouter();
  const busyRef = useRef(false);

  const [pending, setPending] = useState<ProviderName | null>(null);
  const [error, setError] = useState("");

  const facebookEnabled =
    process.env.NEXT_PUBLIC_ENABLE_FACEBOOK_AUTH === "true";

  async function handleSignIn(providerName: ProviderName) {
    if (disabled || busyRef.current) return;

    busyRef.current = true;
    setPending(providerName);
    onPendingChange(true);
    setError("");

    try {
      const auth = getFirebaseAuth();

      const provider =
        providerName === "google"
          ? new GoogleAuthProvider()
          : new FacebookAuthProvider();

      if (provider instanceof GoogleAuthProvider) {
        provider.setCustomParameters({
          prompt: "select_account",
        });
      }

      if (provider instanceof FacebookAuthProvider) {
        provider.addScope("email");
      }

      await signInWithPopup(auth, provider);

      router.replace("/feed");
    } catch (signInError) {
      // Log only the error code, not provider credentials.
      console.error(
        "Social sign-in failed:",
        signInError instanceof FirebaseError
          ? signInError.code
          : "Unexpected error",
      );

      setError(socialError(signInError));
    } finally {
      busyRef.current = false;
      setPending(null);
      onPendingChange(false);
    }
  }

  const buttonsDisabled = disabled || pending !== null;

  return (
    <div className="mt-7">
      <div className="space-y-3">
        <button
          type="button"
          disabled={buttonsDisabled}
          onClick={() => handleSignIn("google")}
          className="button-secondary w-full"
        >
          {pending === "google"
            ? "Connecting to Google…"
            : "Continue with Google"}
        </button>

        {facebookEnabled && (
          <button
            type="button"
            disabled={buttonsDisabled}
            onClick={() => handleSignIn("facebook")}
            className="button-secondary w-full"
          >
            {pending === "facebook"
              ? "Connecting to Facebook…"
              : "Continue with Facebook"}
          </button>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-md bg-danger/5
            p-4 text-sm text-danger"
        >
          {error}
        </p>
      )}

      <div className="mt-7 flex items-center gap-4">
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted">or continue with email</span>
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
