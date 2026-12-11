# Chatter

A blogging and reading platform for writers and readers, built with Next.js and Firebase. Authors write in Markdown and publish stories; readers follow authors, bookmark stories and message each other through an end-to-end encrypted inbox.

**Live demo:** https://chatter-xi-ruby.vercel.app/

## Features

- **Auth:** sign up, log in and password reset with Firebase Authentication
- **Writing:** Markdown editor with drafts, categories and up to five tags per story
- **Reading:** feed, explore page, author pages, bookmarks and reading history
- **Analytics:** view and engagement stats for your own stories
- **Profiles:** display name, bio, interests, avatar and cover image (uploaded to Cloudinary)
- **Status updates:** short status posts with per-status activity
- **Encrypted inbox:** private messages encrypted in the browser, with photo and video attachments, view-once media, emojis and stickers
- **Security rules:** Firestore rules validate every write and keep private collections closed to the browser

## Tech stack

- Next.js 16 (App Router), React 19, TypeScript
- Tailwind CSS 4
- Firebase Authentication and Firestore, Firebase Admin on the server
- Cloudinary for image and media storage
- libsodium and Web Crypto for the encrypted inbox
- Vitest (unit tests) and Playwright (end-to-end tests)
- ESLint and Prettier

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the example environment file and fill in your own values:

   ```bash
   cp .env.example .env.local
   ```

   You need a Firebase project (Authentication and Firestore enabled), a Firebase Admin service account, and a Cloudinary account.

3. Publish the Firestore rules in `firestore.rules` to your project.

4. Start the dev server and open http://localhost:3000:

   ```bash
   npm run dev
   ```

## Scripts

| Command                 | What it does                   |
| ----------------------- | ------------------------------ |
| `npm run dev`           | Start the development server   |
| `npm run build`         | Build for production           |
| `npm run lint`          | Run ESLint                     |
| `npm run typecheck`     | Type-check the project         |
| `npm test`              | Run the Vitest unit tests      |
| `npm run test:e2e`      | Run the Playwright e2e tests   |
| `npm run format:check`  | Check formatting with Prettier |

## Project structure

```
app/          Routes, pages and API route handlers
components/   Shared UI components
features/     Feature modules (analytics, auth, inbox, profile, stories)
lib/          Firebase, crypto and data helpers
tests/        Unit (Vitest) and end-to-end (Playwright) tests
```

## Notes

- Never put server secrets (`CLOUDINARY_API_SECRET`, `FIREBASE_ADMIN_PRIVATE_KEY`) in a `NEXT_PUBLIC_` variable.
- More detailed notes on individual features are in the `README-*.md` files in the project root.

## Author

Oghogho Paul Orieno. [Portfolio](https://oghogho-portfolio.vercel.app/) · [GitHub](https://github.com/Lgdsgoldenboy/) · [LinkedIn](https://www.linkedin.com/in/oghogho-orieno-58ba50204)
