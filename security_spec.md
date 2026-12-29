# GreenFix Security Specification (Phase 0)

## Data Invariants

1. **Public Read, Anonymous Write**: Visitors may read `/reports/{reportId}` and `/lostFound/{itemId}` without signing in. No reporter name, email, or UID is stored in `/reports`, `/lostFound`, the UI, or CSV exports. Creating reports, voting, or posting Lost/Found items uses Firebase Anonymous Authentication silently in the background.
2. **Exact Report & Item Schemas**: Every document contains only the exact allowed keys declared in `firebase-blueprint.json`. Shadow/PII fields are rejected.
3. **One Vote Per Session Per Report (Atomic)**: Supporting a report requires a `writeBatch` creating `/votes/{reportId}_{uid}` AND incrementing `/reports/{reportId}.votes` by exactly `1`.
4. **Found Item Secret Isolation**:
   - On `/lostFound/{itemId}`, every `found` item MUST have `contact == ""` and a non-empty `question`. Neither the secret answer nor the collection info is stored in `/lostFound`.
   - The normalized secret answer (`trim().toLowerCase().replace(/\s+/g, ' ')`) is SHA-256 hashed on the client and stored only in `/lostFoundSecrets/{itemId}` (`answerHash`, admin-only read) and as the document ID of `/lostFoundSecrets/{itemId}/claims/{answerHash}` (`contact`).
   - Reading `/lostFoundSecrets/{itemId}/claims/{answerHash}` requires `allow get` where `answerHash == get(/lostFoundSecrets/{itemId}).data.answerHash` (or `isAdmin()`). `allow list` is `false`. Wrong answers return `PERMISSION_DENIED` with zero data leaked.
5. **Password-Only Admin by UID**: Google sign-in is removed. Admin login uses Firebase Email/Password authentication with the fixed email `202601120034@mitaoe.ac.in` and no sign-up UI. `firestore.rules` grants admin rights solely to `request.auth != null && request.auth.token.firebase.sign_in_provider != 'anonymous' && request.auth.uid == 'ADMIN_UID'`, without requiring `email_verified`.
6. **Admin-Only Actions**: Only the admin UID can start work / mark reports resolved, mark Lost & Found items returned, and delete reports or Lost & Found items (including private secret/claim docs).
7. **Photo Compression Bound**: Optional Lost & Found photos are compressed below 200 KB binary before upload; `firestore.rules` rejects `photo` strings exceeding `275000` chars or non-image data URL prefixes.
8. **Post-Logout Resilience**: After the admin signs out, visitors silently obtain a fresh anonymous session on their next report, vote, or Lost & Found post.

## Dirty Dozen Adversarial Payloads

1. **Unauthenticated Write**: Client with `request.auth == null` attempts to create a report, vote, or Lost/Found item. Expected: `PERMISSION_DENIED`.
2. **Anonymous Admin Escalation**: Anonymous user tries to update report `status`, mark a Lost/Found item `Returned`, or delete a report/item. Expected: `PERMISSION_DENIED`.
3. **Wrong-UID Email/Password User**: Non-admin authenticated user (even with `email_verified: true`) tries to update status or delete a report/item. Expected: `PERMISSION_DENIED`.
4. **Found Item Contact Leak on Create**: Visitor creates a `found` item in `/lostFound` with non-empty `contact` or empty `question`. Expected: `PERMISSION_DENIED`.
5. **Unpaired Found Item Create**: Visitor creates a `found` item in `/lostFound` without atomically creating `/lostFoundSecrets/{itemId}` and `/lostFoundSecrets/{itemId}/claims/{answerHash}`. Expected: `PERMISSION_DENIED`.
6. **Wrong Answer Claim Probe**: Visitor calls `get` on `/lostFoundSecrets/{itemId}/claims/{wrongHash}`. Expected: `PERMISSION_DENIED` (no collection info or answer sent).
7. **Claim Collection Enumeration**: Visitor calls `list` on `/lostFoundSecrets/{itemId}/claims` or `get`/`list` on `/lostFoundSecrets/{itemId}`. Expected: `PERMISSION_DENIED`.
8. **Oversized Photo / Bad Prefix**: Visitor submits a `photo` data URL longer than `275000` chars or starting with `data:text/html`. Expected: `PERMISSION_DENIED`.
9. **State Shortcutting / Re-opening**: Admin jumps report `status` `0 -> 2`, votes on a resolved report (`status == 2`), or re-opens a returned Lost/Found item (`status == 1 -> 0`). Expected: `PERMISSION_DENIED`.
10. **Double or Detached Vote**: User votes twice on the same report, increments `votes` without creating `/votes/{reportId}_{uid}`, or jumps `votes` by `+5`. Expected: `PERMISSION_DENIED`.
11. **Shadow / PII Field Injection**: User creates a report or Lost/Found item containing `name`, `email`, `uid`, or `answer`. Expected: `PERMISSION_DENIED`.
12. **Other Vote Scraping**: User A queries `/votes` without `uid == User A`, or probes User B's vote doc ID. Expected: `PERMISSION_DENIED`.
