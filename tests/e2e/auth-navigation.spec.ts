import { test, expect } from "@playwright/test";

test("a visitor can navigate from the landing page to login", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page).toHaveTitle(/Chatter/i);

  const loginLink = page.locator('a[href="/login"]').first();

  await expect(loginLink).toBeVisible();
  await loginLink.click();

  await expect(page).toHaveURL(/\/login\/?$/);
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
});

test("a visitor can open signup from the login page", async ({ page }) => {
  await page.goto("/login");

  const signupLink = page.locator('a[href="/signup"]').first();

  await expect(signupLink).toBeVisible();
  await signupLink.click();

  await expect(page).toHaveURL(/\/signup\/?$/);
  await expect(page.locator('input[type="email"]')).toBeVisible();

  // Signup should include both password and confirmation fields.
  const passwords = page.locator('input[type="password"]');

  await expect(passwords).toHaveCount(2);
  await expect(passwords.nth(0)).toBeVisible();
  await expect(passwords.nth(1)).toBeVisible();
});

test("a visitor can navigate to password recovery", async ({ page }) => {
  await page.goto("/login");

  const recoveryLink = page.locator('a[href="/forgot-password"]').first();

  await expect(recoveryLink).toBeVisible();
  await recoveryLink.click();

  await expect(page).toHaveURL(/\/forgot-password\/?$/);
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('button[type="submit"]')).toBeVisible();
});

test("a signed-out visitor is redirected from the feed to login", async ({
  page,
}) => {
  await page.goto("/feed");

  // Allows a return URL such as /login?next=/feed.
  await expect(page).toHaveURL(/\/login(?:\/)?(?:\?.*)?$/);
  await expect(page.locator('input[type="email"]')).toBeVisible();
});

test("a signed-out visitor cannot access the story editor", async ({
  page,
}) => {
  await page.goto("/write");

  await expect(page).toHaveURL(/\/login(?:\/)?(?:\?.*)?$/);
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator("#story-content")).toHaveCount(0);
});
