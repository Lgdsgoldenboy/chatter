# Chatter: status views and conversations

## Install

Extract the update ZIP into your Chatter project root and merge folders. The ZIP contains only the following changed/new files, preserving other project files:

- NEW app/api/status/[id]/[statusId]/activity/route.ts
- NEW features/profile/status-activity.tsx
- UPDATED features/profile/status-panel.tsx
- NEW lib/status-activity.ts
- UPDATED scripts/cleanup-statuses.mjs
- UPDATED firestore.rules
- NEW tests/unit/status-activity.test.ts

No dependency or environment variable changes are required. The archive is based on the source you supplied. If you changed firestore.rules after that upload, merge the new activity deny rule rather than overwriting those newer changes.

Run in your project:

```bash
npm run format
npm run lint
npm run typecheck
npm test
npm run build
```

Publish the updated Firestore rules using your existing rules deployment workflow. The new activity subcollections deny browser SDK access; the authenticated server API applies all permissions. The supplied rules already default-deny these paths, so the extra rule makes the intent explicit.

## What changed

Each existing status card now contains a conversation panel. This works anywhere that renders StatusPanel, including the selected status on the feed and author/profile views.

Views are recorded when any part of a status card is visible for one second in a foreground browser tab. Merely fetching the feed or viewing its profile-circle previews does not count. The author is excluded, and a deterministic viewer document prevents repeat views from increasing the count. The author can see unique view totals and a paginated viewer list (50 at a time). Other users never receive that list or count through the activity API. Viewer names are snapshots from the users profile at the time of viewing; missing names appear as Reader.

Conversations support top-level comments and replies to replies, through four reply levels. Text is rendered as plain React text, not raw HTML. All eligible status viewers can read the conversation; these are not private inbox messages and are not end-to-end encrypted. Comments remain visible if their writer later unfollows; current readers must still have status access. The existing author/viewer block checks apply. There is no separate per-comment hiding between other participants in this release.

The server enforces followers/friends access, either-direction author/viewer blocking, deletion, and expiry for every request. Friends means mutual following. Repeated submissions with the same request ID cannot create duplicate comments. Limits: 1,000 characters per comment, 30 comments per account per status, 200 comments total per status, and three seconds between new comments. Failed submissions retain the draft and retry ID. Open discussions refresh every 15 seconds and on window focus; manual Refresh is available. Polling pauses while the author expands the viewer list so pagination is not reset. There are no push notifications for status replies in this update.

The UI removes conversation data at expiry, and the server rejects expired reads/writes without waiting for cleanup. Content already seen cannot be recalled from screenshots or copies.

## Cleanup

The existing cleanup script now removes views, comments, and per-status comment limits before deleting the expired parent record. Existing media lifecycle handling is preserved. If cleanup is interrupted, the parent remains for a later run. Preview mode does not delete anything; it labels parent deletions as DELETE STATUS AND ACTIVITY.

```bash
node --env-file=.env.local scripts/cleanup-statuses.mjs
```

After reviewing the preview:

```bash
node --env-file=.env.local scripts/cleanup-statuses.mjs --apply
```

Use the updated script in any existing scheduled cleanup job. No schedule is created by this patch. Activity collections use ordinary single-field ordering; no new composite indexes are introduced. Existing status cleanup collection-group indexes remain necessary.

## Manual acceptance checks before production

Use two test accounts and a third non-follower if available. Do not reset any messaging keys.

1. A posts a followers status. B follows A and opens it for at least a second. A opens Views and conversation: B appears and total is 1.
2. B refreshes and reopens. Total stays 1. A viewing their own status does not add a view.
3. B comments; A replies; B replies to A's comment. Refresh both panels and check the tree, names, and timestamps.
4. Try double submission/retry. Only one comment should exist for the request ID. Empty and overlong comments must fail; rapid new comments receive a wait message.
5. A posts a friends-only status. B cannot access it until A also follows B. A non-follower must not be able to access the activity URL directly.
6. Block B from A (and test the reverse direction). Refresh B's panel: activity must disappear and further writes fail.
7. Delete A's status while B has it open. B's next refresh/request must fail. Let a test status expire (or shorten its expiresAt in a test project): the card disappears, and API reads/writes fail at expiry.
8. Run cleanup preview then apply against that expired test status. Confirm the parent and its comments/views/commentLimits are removed. Confirm active statuses remain.
9. If more than 50 viewers are available, verify Load more viewers and confirm a non-owner never receives viewers in the API response.

## Validation performed for this delivery

- Syntax transformation of new/changed TypeScript/TSX, tests and cleanup script passed.
- Direct Node assertions passed for audience, expiry, input length and ID validation.
- A mocked Firestore API harness passed authorization, unique-view deduplication, owner-only viewer visibility, idempotent comments, conflicting ID rejection, rate limiting, parent replies, missing-parent rejection, block checks, friends access and expiry.
- Nine Vitest tests are included for access policy and comment validation.
- The full application dependencies, build, real Firestore transaction concurrency, Cloudinary cleanup and browser flow were NOT run here: the uploaded archive is partial source, not a complete runnable project. Run the local checks and the two-account checklist above before pushing.
