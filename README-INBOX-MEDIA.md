# Chatter inbox: private photos and videos

Project root: `C:\Users\USER\Desktop\chatter`

Back up/commit your current work. Merge this package into that folder and replace matching files only. Keep the existing emoji/sticker files. No npm dependencies or new environment variables are required.

## Replace these files

- `features/inbox/encrypted-thread.tsx`
- `features/inbox/message-content.tsx`
- `lib/inbox-crypto.ts`
- `lib/message-content.ts`
- `app/api/inbox/encrypted/route.ts`

## Add these files

- `features/inbox/media-message.tsx`
- `features/inbox/inbox-media.module.css`
- `lib/inbox-media-content.ts`
- `lib/inbox-media-crypto.ts`
- `lib/inbox-media-client.ts`
- `lib/inbox-media-access.ts`
- `lib/server-inbox-media.ts`
- `app/api/inbox/media/route.ts`
- `scripts/cleanup-inbox-media.mjs`
- `tests/unit/inbox-media.test.ts`

The supplied `app/api/media/route.ts` and `app/api/media/sign/route.ts` were reviewed and do not need replacing. Inbox attachments use their own endpoint and storage folder.

## Firebase and Cloudinary

The existing `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` and Firebase Admin credentials are used on the server. Never put the API secret in a NEXT_PUBLIC variable.

Merge `firestore-inbox-media.rules.txt` into the existing Firestore rules and publish them. The two new collections must not allow browser reads or writes. Firebase Admin bypasses these client rules. If your rules have a broad wildcard allow, narrow it: an explicit false rule cannot override another matching allow. Preserve your current story/profile/message rules.

Cloudinary must allow authenticated raw uploads and downloads. Uploaded files are `.bin` encrypted blobs, not public photos/videos. The application checks 5 MiB photo and 20 MiB video limits, permits 20 inbox upload reservations per account per UTC day, and verifies stored file size before linking a message. Your Cloudinary plan may impose a smaller raw upload limit. These are not unlimited/free storage guarantees.

The browser uploads directly to Cloudinary using a signed, fixed asset ID. A signed upload does not enforce an application-specific byte limit before provider storage: Cloudinary's account limits apply there. A modified client could upload a larger orphan file, which cannot be linked to a valid message and is due for cleanup. Cloudinary presets do not support per-preset file-size limits. Monitor account usage and run cleanup before opening this to large public traffic.

## Use

1. Open a conversation and click the paperclip beside the emoji button.
2. Choose a JPG, PNG or WebP photo (up to 5 MiB), or MP4/WebM video (up to 20 MiB, subject to provider limits).
3. Review the preview. Use the X to remove it or the view-once button to change its viewing mode.
4. Press Send. The composer shows preparation, upload progress and final sending. Cancel is available while uploading.
5. Ordinary attachments show a Load photo/video button in history to avoid automatically downloading every file. Opening a view-once attachment starts its download automatically.

One file is sent per message. A separate text draft is retained; captions, audio/files, multiple attachments and transcoding are not included. Video playback depends on codecs supported by the recipient's browser. Use a browser-playable MP4 or WebM. Encryption prevents Cloudinary from transforming/transcoding the original contents.

## Privacy and delivery

Each file is encrypted in the sender's browser with a fresh AES-256-GCM key and 12-byte IV. Authenticated metadata binds the file to its message ID, sender, recipient, MIME type and size. The key, IV and filename travel inside the existing encrypted message envelope; the server/provider stores encrypted file bytes. File metadata such as size, conversation membership and timing is still visible to the service.

The message transaction verifies attachment ownership, recipient, viewing mode, pending state and upload size. Linking is atomic with sending. A retry uses the same pending message; successful retries do not duplicate messages or restore consumed view-once content.

Downloads go through the authenticated Next.js endpoint. It checks membership and blocking and streams ciphertext from a server-held signed provider URL. Decryption happens in the receiving browser. This incurs bandwidth on both Cloudinary and the application host. Hosting must support streaming responses for the configured attachment sizes and the route's 60-second duration. Large uploads do not pass through a Next.js request body.

For view-once media, the existing atomic open operation deletes the encrypted message envelope and issues a recipient-only access token valid for two minutes. The browser loads the file during that window and revokes its local Blob URL when the view closes or the tab is hidden. The file can finish downloading after the access check; the access window gates starting a download, not the entire viewing session. Closing does not guarantee another tab or a modified client cannot retain content. View once cannot prevent screenshots, recording, or a recipient saving decrypted bytes.

The receiver's key is not stored in the attachment record. The two-minute token is temporary download authorization, not the decryption key, and its hash is stored on the consumed message. Existing ordinary text and sticker messages remain supported. Both participants need the updated frontend for media display; an older client may show the descriptor text, so refresh both browsers after installation.

## Cleanup

Unsent/cancelled uploads become eligible after 24 hours. Consumed view-once files become eligible after 15 minutes. Normal sent media is retained; deleting messages/accounts does not yet delete normal attachment files automatically.

Preview first:

```bash
node --env-file=.env.local scripts/cleanup-inbox-media.mjs
```

Apply the previewed cleanup:

```bash
node --env-file=.env.local scripts/cleanup-inbox-media.mjs --apply
```

Each run processes at most 100 due records. Schedule this on a trusted server before deployment, for example hourly. No scheduler is installed by this package. Cleanup claims each record in a transaction before deleting its provider asset, preventing a concurrent send from linking a file being deleted. Failed provider deletions remain queued for retry; tombstones prevent reuse of old IDs.

## Validate locally

```bash
npm run format
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

With two accounts, test a photo and a short video in both directions, refresh normal history, cancel and retry an upload, and test view-once opening/closing/hiding the tab. Verify blocked accounts and a third account cannot download the media. Test an oversized file, interrupted network, expired view-once token, and cleanup preview. Confirm ordinary text/stickers still work. If Turbopack has a stale module error, stop the dev server, remove `.next`, and restart.

Validation here: all source/script/test files passed Babel syntax transformation. Direct Node/Web Crypto assertions passed for encryption/decryption, ciphertext tampering, substituted recipient/MIME, size limits, malformed descriptors and the view-once token gate. The Vitest file contains five focused tests covering these cases. Actual Cloudinary transfer, Firebase transaction integration, React rendering, full TypeScript/lint/build and browser E2E tests were not run in this workspace. The uploaded sources are available, but the complete project dependencies and browser runtime are not.

## Provider references

- [Cloudinary raw uploads and delivery types](https://cloudinary.com/documentation/upload_parameters)
- [Cloudinary authenticated delivery](https://cloudinary.com/documentation/control_access_to_media)
- [Upload preset limits](https://cloudinary.com/documentation/upload_presets)
