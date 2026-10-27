"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { FirebaseError } from "firebase/app";
import { Globe, MapPin } from "lucide-react";
import ProfileImage from "@/components/ui/profile-image";
import ThemeSelector from "@/components/ui/theme-selector";
import FollowControls from "@/features/profile/follow-controls";
import ProfileImageUpload from "@/features/profile/profile-image-upload";
import ReadingHistorySettings from "@/features/profile/reading-history-settings";
import StatusPanel from "@/features/profile/status-panel";
import { storyCategories } from "@/lib/stories";
import {
  loadMyProfile,
  saveMyProfile,
  sendMyPasswordReset,
} from "@/lib/profile";
import type { MyProfile, ProfileDetails } from "@/lib/profile";

type ProfilePanelProps = {
  mode: "view" | "edit";
};

function readableError(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "permission-denied":
        return "We couldn’t access your profile. Please try again.";

      case "auth/too-many-requests":
        return "Too many requests. Please wait before trying again.";

      case "auth/network-request-failed":
      case "unavailable":
        return "Check your internet connection and try again.";

      default:
        return "We couldn’t complete your request. Please try again.";
    }
  }

  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export default function ProfilePanel({ mode }: ProfilePanelProps) {
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [form, setForm] = useState<ProfileDetails | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const busyRef = useRef(false);

  function handleImageBusy(uploading: boolean) {
    busyRef.current = uploading;
    setBusy(uploading);
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const result = await loadMyProfile();

        if (!cancelled) {
          setProfile(result);
          setForm(result.details);
        }
      } catch (loadError) {
        console.error("Profile load failed:", loadError);

        if (!cancelled) {
          setLoadFailed(true);
          setError(readableError(loadError));
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  function changeField(
    field: Exclude<keyof ProfileDetails, "interests">,
    value: string,
  ) {
    setForm((current) => (current ? { ...current, [field]: value } : current));
    setMessage("");
    setError("");
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!form || busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = await saveMyProfile(form);

      setForm(result.details);
      setProfile((current) =>
        current ? { ...current, details: result.details } : current,
      );

      setMessage(
        result.nameSynced
          ? "Your profile changes are saved."
          : "Your profile was saved, but your account name couldn’t synchronize. Save again to retry.",
      );
    } catch (saveError) {
      console.error("Profile save failed:", saveError);
      setError(readableError(saveError));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handlePasswordReset() {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await sendMyPasswordReset();
      setMessage(
        "Password-reset email sent. Check your inbox and spam folder.",
      );
    } catch (resetError) {
      console.error("Password reset failed:", resetError);
      setError(readableError(resetError));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (loadFailed) {
    return (
      <section className="p-8">
        <h1 className="text-3xl">Couldn&apos;t load your profile.</h1>

        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="button-secondary mt-6"
        >
          Try again
        </button>
      </section>
    );
  }

  if (!profile || !form) {
    return (
      <p role="status" className="p-8 text-muted">
        Loading your profile…
      </p>
    );
  }

  const initials =
    profile.details.displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "CW";

  if (mode === "view") {
    const details = profile.details;

    return (
      <section className="mx-auto max-w-4xl px-5 py-10 sm:px-8 lg:py-14">
        <p className="eyebrow mb-7">Your profile</p>

        <ProfileImage
          src={details.coverUrl}
          alt=""
          cover
          className="mb-6 aspect-[3/1] w-full"
        />

        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <ProfileImage
            src={details.avatarUrl}
            alt={`${details.displayName || "Your"} profile picture`}
            fallback={initials}
            className="size-24 font-serif text-3xl"
          />

          <div className="min-w-0 flex-1">
            <h1 className="break-words text-4xl tracking-tight sm:text-5xl">
              {details.displayName || "Chatter writer"}
            </h1>

            <FollowControls />

            <p
              className="mt-5 whitespace-pre-wrap break-words
              text-lg leading-relaxed text-muted"
            >
              {details.bio || "Add a bio to introduce yourself."}
            </p>

            <div className="mt-6 flex flex-wrap gap-5 text-sm text-muted">
              {details.location && (
                <p className="flex items-center gap-2">
                  <MapPin size={17} aria-hidden="true" />
                  {details.location}
                </p>
              )}

              {details.website && /^https?:\/\//i.test(details.website) && (
                <a
                  href={details.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-primary underline"
                >
                  <Globe size={17} aria-hidden="true" />
                  Visit website
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </div>
          </div>

          <Link href="/settings" className="button-secondary shrink-0">
            Edit profile
          </Link>
        </div>

        <StatusPanel />

        <div className="mt-12 border-t border-border pt-8">
          <h2 className="text-3xl">Your words on Chatter</h2>
          <p className="mt-4 text-muted">
            Revisit your published stories or continue a draft.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/my-stories" className="button-primary">
              My stories
            </Link>
            <Link href="/write" className="button-secondary">
              Write a story
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-3xl px-5 py-8 sm:px-8 lg:py-12">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div>
          <p className="eyebrow mb-3">Account settings</p>
          <h1 className="text-4xl tracking-tight">Make yourself at home.</h1>
        </div>

        <Link href="/profile" className="button-secondary">
          View profile
        </Link>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-md bg-danger/5 p-4 text-sm text-danger"
        >
          {error}
        </p>
      )}

      {message && (
        <p
          role="status"
          className="mt-6 rounded-md bg-surface-muted
            p-4 text-sm text-primary"
        >
          {message}
        </p>
      )}

      <section className="mt-8 border-y border-border py-6">
        <ThemeSelector />
      </section>

      <form onSubmit={handleSave} className="mt-9">
        <fieldset disabled={busy} className="space-y-6">
          <legend className="sr-only">Profile details</legend>

          <ProfileImageUpload
            label="Profile picture"
            value={form.avatarUrl}
            disabled={busy}
            onChange={(url) => changeField("avatarUrl", url)}
            onBusyChange={handleImageBusy}
          />

          <ProfileImageUpload
            label="Profile cover"
            value={form.coverUrl}
            cover
            disabled={busy}
            onChange={(url) => changeField("coverUrl", url)}
            onBusyChange={handleImageBusy}
          />

          <div>
            <label htmlFor="profile-name" className="form-label">
              Full name
            </label>
            <input
              id="profile-name"
              value={form.displayName}
              onChange={(event) =>
                changeField("displayName", event.target.value)
              }
              autoComplete="name"
              required
              minLength={2}
              maxLength={80}
              className="form-input"
            />
          </div>

          <div>
            <label htmlFor="profile-bio" className="form-label">
              Bio
            </label>
            <textarea
              id="profile-bio"
              value={form.bio}
              onChange={(event) => changeField("bio", event.target.value)}
              maxLength={300}
              rows={4}
              placeholder="What do you love to read or write about?"
              aria-describedby="bio-length"
              className="form-input"
            />
            <p id="bio-length" className="mt-2 text-xs text-muted">
              {form.bio.length}/300 characters
            </p>
          </div>

          <div>
            <label htmlFor="profile-location" className="form-label">
              Location
            </label>
            <input
              id="profile-location"
              value={form.location}
              onChange={(event) => changeField("location", event.target.value)}
              placeholder="City, country"
              maxLength={100}
              className="form-input"
            />
          </div>

          <div>
            <label htmlFor="profile-website" className="form-label">
              Website
            </label>
            <input
              id="profile-website"
              type="url"
              value={form.website}
              onChange={(event) => changeField("website", event.target.value)}
              placeholder="https://your-website.com"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={200}
              className="form-input"
            />
          </div>

          <fieldset aria-describedby="reading-interests-help">
            <legend className="text-xl font-medium">Reading interests</legend>

            <p id="reading-interests-help" className="mt-2 text-sm text-muted">
              Choose topics you enjoy. Matching stories will appear first in
              your For you feed. Leave everything unchecked to see the latest
              stories.
            </p>

            <div className="mt-4 flex flex-wrap gap-3">
              {storyCategories.map((interest) => {
                const selected = form.interests.includes(interest);

                return (
                  <label
                    key={interest}
                    className={`flex min-h-11 cursor-pointer items-center gap-3
                      rounded-md border px-4 py-3 text-sm ${
                        selected
                          ? "border-primary bg-surface-muted text-primary"
                          : "border-border"
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      className="size-4 accent-primary"
                      onChange={(event) => {
                        const checked = event.target.checked;

                        setForm((current) => {
                          if (!current) return current;

                          return {
                            ...current,
                            interests: checked
                              ? storyCategories.filter(
                                  (category) =>
                                    category === interest ||
                                    current.interests.includes(category),
                                )
                              : current.interests.filter(
                                  (category) => category !== interest,
                                ),
                          };
                        });

                        setMessage("");
                        setError("");
                      }}
                    />
                    {interest}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap gap-3 border-t border-border pt-6">
            <button type="submit" disabled={busy} className="button-primary">
              {busy ? "Please wait…" : "Save changes"}
            </button>

            <button
              type="button"
              onClick={() => {
                setForm(profile.details);
                setError("");
                setMessage("");
              }}
              className="button-secondary"
            >
              Reset changes
            </button>
          </div>
        </fieldset>
      </form>

      <ReadingHistorySettings />

      <section
        aria-labelledby="account-security"
        className="mt-12 border-t border-border pt-8"
      >
        <h2 id="account-security" className="text-2xl">
          Account access
        </h2>

        <p className="mt-4 text-sm text-muted">Email address</p>
        <p className="mt-1 break-words font-medium">{profile.email}</p>

        <p className="mt-5 text-sm text-muted">
          To change your password, request a secure reset link.
        </p>

        <button
          type="button"
          onClick={handlePasswordReset}
          disabled={busy}
          className="button-secondary mt-4"
        >
          Send password-reset email
        </button>
      </section>
    </section>
  );
}
