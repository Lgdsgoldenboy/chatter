# Chatter status workspace and viewed rings

## Install

Merge the ZIP contents into your Chatter project root. It contains only changed/new source files, not credentials, dependencies or build output. This update builds on the status views/conversations update and preserves the lint fixes in your uploaded source.

```bash
npm run format
npm run lint
npm run typecheck
npm test
npm run build
```

No dependency, environment-variable, Firestore-rule, index, or cleanup changes are required for this update. The existing server-only `views/{viewerId}` documents provide seen state. Your existing status cleanup continues to remove those documents after expiry.

## Behavior

- `/status` is now a full-height workspace: Chatter's existing navigation rail, a list with My status / Recent updates / Viewed updates, and a viewing pane. On narrow screens it shows the list or viewer with a Back button.
- The regular dashboard sidebar and inbox rail now include Status. The status workspace uses the existing chat rail CSS already in your app; no global CSS is replaced.
- Each active status gets its own ring segment. Unseen = green; seen = muted grey. An author's own statuses retain green rings but do not contribute to unread totals.
- Seen state is per signed-in account, read from the saved view records. B seeing A does not mark A seen for C.
- Acknowledged views update the current page immediately. Other devices/tabs read the saved state on focus, refresh, or the next 30-second feed poll. This is polling, not a live WebSocket subscription.
- When all active statuses from an author have been viewed, that author moves into Viewed updates. Posting another status moves them back to Recent updates.
- Feed thumbnails link directly to `/status?author=...`; your empty My status links to the composer. Broken or missing avatars display initials instead of a missing placeholder image.
- The viewer shows one status at a time, starting with the earliest unseen status. Previous/Next and segment buttons let you choose updates. There is no automatic advancement in this release; it avoids interrupting video playback and conversations.
- Existing photo/video rendering, audience selection, publishing, deletion, threaded conversations, and owner-only viewer lists remain available. Create a new status with the plus button. All server permission checks still apply.
- A view is recorded only after the displayed status intersects the viewport for one second while the tab is visible. Merely showing a feed thumbnail does not mark it seen. Fast-skipping before that point leaves the segment green.
- Expired summaries disappear on the next one-second UI tick. The status API and activity API continue to enforce expiry independently.
- Feed pagination loads 20 followed authors per page. Load more people/More updates retrieves another page, even if the previous page contains no active statuses. Search filters the loaded pages. Viewed authors are not hidden until their statuses expire.

## Files

Updated:

- app/(dashboard)/status/page.tsx
- app/api/status-feed/route.ts
- app/api/status/[id]/route.ts
- components/layout/dashboard-shell.tsx
- components/ui/status-ring.tsx
- features/profile/feed-statuses.tsx
- features/profile/status-activity.tsx
- features/profile/status-panel.tsx

New:

- features/profile/status-workspace.tsx
- features/profile/status-workspace.module.css
- features/profile/use-status-feed.ts
- lib/status-summary.ts
- tests/unit/status-summary.test.ts

## Test before pushing

1. A posts two followers statuses. B follows A. B's feed and Status list should show two green segments for A.
2. Open A's status as B and keep the first update visible for one second. That segment should turn grey; the second remains green. A stays under Recent updates.
3. Open the second update. Once recorded, both segments turn grey and A moves to Viewed updates. Return to the feed: A's segments remain grey.
4. Reload, then sign into B on another browser. Confirm the seen state remains. Sign in as C, a different eligible follower: C should still see green segments unless C viewed those statuses.
5. A posts a third update. After refresh/poll, B sees one new green segment. Opening A should start on the earliest unseen update.
6. Try the sidebar Status link, feed links, My status, plus composer, profile link, Previous/Next, comments and nested replies. Confirm publishing/deleting still works.
7. Test a missing profile photo and a failed image: initials should fit inside the avatar circle.
8. Test a phone-sized window: opening an author should show the viewer; Back returns to the list. Confirm the navigation rail remains usable.
9. Test followers/friends-only and blocking with a third account. Unauthorized statuses must remain unavailable, including via a direct author URL.
10. Let a status expire while open: it must disappear. Its ring segment must disappear too.

## Validation and limits

Syntax transformation passed across the supplied and new TS/TSX files. Direct Node assertions passed for partial viewing, deduplication, new updates, expiry, own-status handling and initials. A mocked feed API check confirmed per-viewer seen isolation plus friends-only and blocked-author filtering. Seven Vitest tests are included for summary behavior.

The uploaded archive is partial project source. Full lint, typecheck, Next build, live Firestore requests, and actual browser visual/interaction tests were not run in this environment. Run the commands and two-account checks above in your project before deployment.

Each feed refresh now also reads the current viewer's view document for each accessible status. Load-more refreshes re-read the loaded pages. For much larger follow graphs, consider denormalized per-author unread summaries to reduce Firestore reads; that is not part of this patch.
