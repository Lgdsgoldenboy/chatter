"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { FirebaseError } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import SocialAuthButtons from "@/features/auth/social-auth-buttons";
import { getFirebaseAuth } from "@/lib/firebase";

type AuthMode = "signup" | "login" | "reset";

type AuthFormProps = {
  mode: AuthMode;
};

const content = {
  signup: {
    title: "Find your people. Share your words.",
    description: "Create your account and begin your next chapter.",
    button: "Create account",
    pending: "Creating your account…",
  },
  login: {
    title: "Welcome back.",
    description: "There’s a good story waiting for you.",
    button: "Log in",
    pending: "Logging in…",
  },
  reset: {
    title: "Forgot your password?",
    description: "Enter your email and we’ll send you a reset link.",
    button: "Send reset link",
    pending: "Sending reset link…",
  },
};

function getErrorMessage(error: unknown): string {
  if (!(error instanceof FirebaseError)) {
    return "Something went wrong. Please try again.";
  }

  switch (error.code) {
    case "auth/email-already-in-use":
      return "We couldn’t create this account. Try logging in or resetting your password.";

    case "auth/invalid-email":
      return "Enter a valid email address.";

    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "The email or password is incorrect.";

    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Choose a stronger password that meets the account requirements.";

    case "auth/too-many-requests":
      return "Too many attempts. Please wait a little before trying again.";

    case "auth/network-request-failed":
      return "Check your internet connection and try again.";

    case "auth/user-disabled":
      return "This account is unavailable.";

    default:
      return "We couldn’t complete your request. Please try again.";
  }
}

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const submitting = useRef(false);
  const feedbackRef = useRef<HTMLDivElement>(null);

  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [socialPending, setSocialPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [accountCreated, setAccountCreated] = useState(false);

  const isSignup = mode === "signup";
  const isReset = mode === "reset";
  const copy = content[mode];

  function focusFeedback() {
    requestAnimationFrame(() => feedbackRef.current?.focus());
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting.current || socialPending) return;

    setError("");
    setSuccess("");

    const formData = new FormData(event.currentTarget);

    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const confirmation = String(formData.get("confirmation") ?? "");

    if (isSignup && name.length < 2) {
      setError("Enter your name using at least two characters.");
      focusFeedback();
      return;
    }

    if (isSignup && password.length < 8) {
      setError("Use at least eight characters for your password.");
      focusFeedback();
      return;
    }

    if (isSignup && password !== confirmation) {
      setError("Your passwords do not match.");
      focusFeedback();
      return;
    }

    submitting.current = true;
    setPending(true);

    try {
      const auth = getFirebaseAuth();

      if (isReset) {
        try {
          await sendPasswordResetEmail(auth, email);
        } catch (resetError) {
          // Keep the response the same for an unknown email address.
          if (
            !(resetError instanceof FirebaseError) ||
            resetError.code !== "auth/user-not-found"
          ) {
            throw resetError;
          }
        }

        setSuccess(
          "If an account exists for this email, a reset link is on its way. Check your inbox and spam folder.",
        );
        focusFeedback();
        return;
      }

      if (isSignup) {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email,
          password,
        );

        // Account creation and saving the display name are separate
        // operations. Do not ask the user to register again if only
        // the name update fails.
        try {
          await updateProfile(credential.user, {
            displayName: name,
          });
        } catch {
          setAccountCreated(true);
          setSuccess(
            "Your account was created, but we couldn’t save your name. You can continue to your account.",
          );
          focusFeedback();
          return;
        }
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }

      router.replace("/feed");
    } catch (authError) {
      console.error("Chatter authentication failed:", authError);

      setError(getErrorMessage(authError));
      focusFeedback();
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="auth-heading">
      <h1 id="auth-heading" className="text-4xl tracking-tight sm:text-5xl">
        {copy.title}
      </h1>

      <p className="mt-4 text-muted">{copy.description}</p>

      {!isReset && !accountCreated && (
        <SocialAuthButtons
          disabled={pending}
          onPendingChange={setSocialPending}
        />
      )}

      <div ref={feedbackRef} tabIndex={-1} className="outline-none">
        {error && (
          <p
            role="alert"
            className="mt-6 rounded-md border border-danger/25
              bg-danger/5 p-4 text-sm text-danger"
          >
            {error}
          </p>
        )}

        {success && (
          <div
            role="status"
            className="mt-6 rounded-md border border-primary/20
              bg-surface-muted p-4 text-sm text-primary"
          >
            <p>{success}</p>

            {accountCreated && (
              <Link
                href="/feed"
                className="mt-3 inline-block font-semibold underline"
              >
                Continue to your account
              </Link>
            )}
          </div>
        )}
      </div>

      {!accountCreated && (
        <form onSubmit={handleSubmit} aria-busy={pending} className="mt-8">
          <fieldset disabled={pending || socialPending} className="space-y-5">
            <legend className="sr-only">{copy.button}</legend>

            {isSignup && (
              <div>
                <label htmlFor="name" className="form-label">
                  Full name
                </label>
                <input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="Your full name"
                  required
                  minLength={2}
                  maxLength={80}
                  className="form-input"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="form-label">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="you@example.com"
                required
                className="form-input"
              />
            </div>

            {!isReset && (
              <div>
                <label htmlFor="password" className="form-label">
                  Password
                </label>

                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      isSignup ? "new-password" : "current-password"
                    }
                    required
                    minLength={isSignup ? 8 : undefined}
                    aria-describedby={isSignup ? "password-help" : undefined}
                    className="form-input pr-20"
                  />

                  <button
                    type="button"
                    aria-controls="password"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((shown) => !shown)}
                    className="absolute inset-y-0 right-0 px-4
                      text-sm font-medium text-primary"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>

                {isSignup && (
                  <p id="password-help" className="mt-2 text-xs text-muted">
                    Use at least 8 characters.
                  </p>
                )}
              </div>
            )}

            {isSignup && (
              <div>
                <label htmlFor="confirmation" className="form-label">
                  Confirm password
                </label>
                <input
                  id="confirmation"
                  name="confirmation"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  className="form-input"
                />
              </div>
            )}

            {mode === "login" && (
              <div className="text-right">
                <Link
                  href="/forgot-password"
                  className="text-sm text-primary underline
                    underline-offset-4"
                >
                  Forgot password?
                </Link>
              </div>
            )}

            <button
              type="submit"
              disabled={pending || socialPending}
              className="button-primary w-full"
            >
              {pending ? copy.pending : copy.button}
            </button>
          </fieldset>
        </form>
      )}

      <p className="mt-7 text-center text-sm text-muted">
        {isSignup ? (
          <>
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-primary underline">
              Log in
            </Link>
          </>
        ) : isReset ? (
          <Link href="/login" className="font-medium text-primary underline">
            Back to log in
          </Link>
        ) : (
          <>
            New to Chatter?{" "}
            <Link href="/signup" className="font-medium text-primary underline">
              Create an account
            </Link>
          </>
        )}
      </p>
    </section>
  );
}
