export function isProfileImageUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 2048 &&
    /^https:\/\/res\.cloudinary\.com\/[a-zA-Z0-9_-]+\/image\/upload\/[a-zA-Z0-9/_.,%-]+\.(jpg|jpeg|png|webp)$/.test(
      value,
    )
  );
}

export function validateProfileImage(value: string): string {
  const url = value.trim();

  if (url && !isProfileImageUrl(url)) {
    throw new Error("Please upload a JPG, PNG, or WebP profile image.");
  }

  return url;
}
