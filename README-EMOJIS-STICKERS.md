# Chatter emojis and stickers

Install in `C:\Users\USER\Desktop\chatter`. Merge the package folders into your project; replace only matching files, not entire folders. Back up or commit current work first.

## Files to replace

- `features/inbox/encrypted-thread.tsx`
- `lib/inbox-crypto.ts`

## New files

- `features/inbox/expression-picker.tsx`
- `features/inbox/sticker-creator.tsx`
- `features/inbox/message-content.tsx`
- `features/inbox/expressions.module.css`
- `lib/chat-emojis.ts`
- `lib/message-content.ts`
- `lib/sticker-library.ts`
- `tests/unit/sticker-content.test.ts`
- `tests/unit/sticker-crypto.test.ts`

No new packages or API route changes are required. The two uploaded route files were reviewed and are not replacements in this package. Keep your existing Cloudinary signing and encrypted messaging routes.

## Use

Click the smile button beside the message box. Search 429 emojis or browse Smileys, Hands, Hearts, Animals, Food, Activities and Flags. The hand skin-tone selector adjusts supported hand emojis. Emoji insertion respects the cursor selection and the existing 2,000-character text limit.

Choose **My stickers → Create a sticker**. Select a JPG, PNG or WebP photo up to 8 MB and 4096 × 4096 pixels. Use zoom and horizontal/vertical sliders to crop. Choose rounded, circle or square, and add text/emojis. The description provides accessible alternative text.

Choose **Save & use sticker**, review it in the composer, then press Send. Untick Save if you only want to use it once without adding it to your local collection. A separate text draft is retained when sending a sticker. The view-once toggle also applies to stickers.

Saved stickers are account-scoped in this browser's local storage, up to 24. They are not synced to other devices and are not encrypted at rest in the saved collection. Use the delete icon to remove a saved sticker. Clearing browser storage removes them. Sending a view-once sticker does not delete the sender's saved copy.

## Message compatibility

Stickers are static WebP images, compressed to at most 6,000 image bytes at 96–160 pixels. They are embedded in a validated content envelope inside the existing encrypted text payload. Image bytes, description and content type are encrypted together. There are no public image URLs or Cloudinary uploads for private stickers. Existing message identity checks, send retries, blocking, quota and server consumption of view-once envelopes remain in place.

The existing 14,000-byte ciphertext limit is retained. Ordinary text still has a 2,000-character limit. Received stickers are checked for format, encoded size, dimensions and animation before rendering. This is a photo crop/editor, not automatic background removal, animated stickers or a GIF service.

Both participants must use the updated client to display stickers. Older clients reject the larger sticker payload or display its envelope as text; deploy the updated frontend together and refresh both browsers. Existing plain text and encrypted text messages remain supported.

## Checks

Stop the development server, then run:

```bash
npm run format
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Restart with `npm run dev`. If Turbopack reports stale module factories, stop the server, remove `.next`, and restart. Do not delete your source files or dependencies.

Manual checks with two accounts:

1. Search for Nigeria, love and laugh; insert emojis mid-message and replace selected text.
2. Create a cropped sticker with an emoji caption. Close/reopen My stickers and verify it is saved.
3. Select a sticker, cancel its preview, and confirm no message was sent. Send it and verify the recipient image and label.
4. Refresh both accounts and verify normal sticker history. Verify existing text messages still decrypt.
5. Send a view-once sticker. Open it, close it, refresh, and confirm it cannot be reopened. Hiding the tab should clear its visible contents.
6. Sign out and switch accounts; the previous account's saved collection must not appear. Delete a saved sticker and verify removal.
7. Test browser storage disabled/full, invalid images, large images, light/dark mode, keyboard Escape, and mobile layout.

## Validation performed for this package

All ten TypeScript/TSX source/test files passed Babel syntax transformation. Direct Node assertions passed for actual lossy/lossless WebP fixtures, sticker/text limits, malformed/oversized/animated input rejection, local collection roundtrip, deduplication, account separation and deletion. Storage checks used mocked browser storage and auth.

Two Vitest test files are included: six content-validation tests and two normal/view-once crypto roundtrip tests with context-tampering checks. Full project type checking, lint, those Vitest crypto tests, actual browser canvas rendering and two-account Firebase delivery were not run here because the complete project dependencies/browser runtime are unavailable. Run the checks above before committing or deploying.
