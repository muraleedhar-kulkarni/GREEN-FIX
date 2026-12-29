# GreenFix Security Specification (Phase 0)

## Data Invariants

1. **Public Reports, Private Reporter Contacts**: Visitors may read `/reports/{reportId}` and `/lostFound/{itemId}` without signing in. Reporter `name`, `email`, and `uid` are NEVER stored on `/reports/{reportId}`, never shown to non-admins, and never included in CSV exports. Creating a report atomically writes `/reportContacts/{reportId}` (`reportId`, `name`, `email`, `resolvedEmailSent: false`), readable only by admins. Silent Firebase Anonymous Authentication runs only on submit/vote with no visitor sign-in UI.
2. **Exact Schemas & Legacy Compatibility**: Every document contains only the allowed keys declared in `firebase-blueprint.json`. Shadow fields are rejected. New reports MUST include a non-empty compressed image `photo` (`<= 275000` chars, jpeg/webp/png base64 prefix). Legacy reports without `photo` or without a matching `/reportContacts/{reportId}` remain readable, votable, and resolvable.
3. **One Vote Per Session Per Report (Atomic)**: Supporting a report requires a `writeBatch` creating `/votes/{reportId}_{uid}` AND incrementing `/reports/{reportId}.votes` by exactly `1`.
4. **Found Item Secret Isolation**:
   - On `/lostFound/{itemId}`, every `found` item MUST have `contact == ""` and a non-empty `question`. Neither the secret answer nor the collection info is stored in `/lostFound`.
   - The normalized secret answer (`trim().toLowerCase().replace(/\s+/g, ' ')`) is SHA-256 hashed on the client and stored only in `/lostFoundSecrets/{itemId}` (`answerHash`, admin-only read) and as the document ID of `/lostFoundSecrets/{itemId}/claims/{answerHash}` (`contact`).
   - Reading `/lostFoundSecrets/{itemId}/claims/{answerHash}` requires `allow get` where `answerHash == get(/lostFoundSecrets/{itemId}).data.answerHash` (or `isAdmin()`). `allow list` is `false`. Wrong answers return `PERMISSION_DENIED` with zero data leaked.
5. **Two Admins via Email & Password by UID**: Admin login asks for both email and password using Firebase Email/Password authentication with no fixed email and no sign-up UI. `firestore.rules` grants equal admin rights solely to non-anonymous users with UID in `['IR9PuuQKVFh5zl6GFcsloKHzFUH3', 'di290YnlT0hxJPmK3y17pwY1qLq1']`, without requiring `email_verified`.
6. **Admin-Only Actions & One-Time Resolved Email**: Only the two admin UIDs can read/list `/reportContacts`, start work, mark reports resolved, mark `resolvedEmailSent: false -> true` (one-way, preventing duplicate Resolved emails), mark Lost & Found items returned, and delete reports (plus their contact doc) or Lost & Found items (plus their secret/claim docs).
7. **Photo Compression Bound**: Report photos (required) and Lost & Found photos (optional) are compressed below 200 KB binary before upload; `firestore.rules` rejects `photo` strings exceeding `275000` chars or non-image data URL prefixes.
8. **Post-Logout Resilience**: After an admin signs out, `/reportContacts` state is cleared immediately and visitors silently obtain a fresh anonymous session on their next report, vote, or Lost & Found post.

## Dirty Dozen Adversarial Payloads

1. **Unauthenticated Write**: Client with `request.auth == null` attempts to create a report, contact doc, vote, or Lost/Found item. Expected: `PERMISSION_DENIED`.
2. **Public/Visitor Read of Reporter Contacts**: Unauthenticated visitor or anonymous user calls `get` or `list` on `/reportContacts`. Expected: `PERMISSION_DENIED`.
3. **Anonymous or Wrong-UID Admin Escalation**: Anonymous user or non-listed Email/Password UID tries to read `/reportContacts`, update `status`, mark an item `Returned`, or delete a report/item. Expected: `PERMISSION_DENIED`.
4. **Report Without Contact or Photo**: Visitor creates `/reports/{reportId}` without a non-empty valid `photo`, or without atomically creating `/reportContacts/{reportId}`. Expected: `PERMISSION_DENIED`.
5. **Invalid Reporter Contact / Tampering**: Visitor creates `/reportContacts/{reportId}` with empty `name`, malformed `email`, or `resolvedEmailSent: true`; or an admin tries to edit `name`/`email` or reset `resolvedEmailSent` back to `false`. Expected: `PERMISSION_DENIED`.
6. **Shadow / PII Field on Public Report**: Visitor injects `name`, `email`, or `uid` directly into `/reports/{reportId}`. Expected: `PERMISSION_DENIED`.
7. **Found Item Contact Leak on Create**: Visitor creates a `found` item in `/lostFound` with non-empty `contact` or empty `question`, or without atomically creating `/lostFoundSecrets` and `/claims`. Expected: `PERMISSION_DENIED`.
8. **Wrong Answer Claim Probe / Enumeration**: Visitor calls `get` on `/lostFoundSecrets/{itemId}/claims/{wrongHash}`, `list` on `claims`, or `get`/`list` on `/lostFoundSecrets`. Expected: `PERMISSION_DENIED`.
9. **Oversized Photo / Bad Prefix**: Visitor submits a `photo` data URL longer than `275000` chars or starting with `data:text/html`. Expected: `PERMISSION_DENIED`.
10. **State Shortcutting / Re-opening**: Admin jumps report `status` `0 -> 2`, votes on a resolved report (`status == 2`), or re-opens a returned Lost/Found item (`status == 1 -> 0`). Expected: `PERMISSION_DENIED`.
11. **Double or Detached Vote**: User votes twice on the same report, increments `votes` without creating `/votes/{reportId}_{uid}`, or jumps `votes` by `+5`. Expected: `PERMISSION_DENIED`.
12. **Other Vote Scraping**: User A queries `/votes` without `uid == User A`, or probes User B's vote doc ID. Expected: `PERMISSION_DENIED`.
