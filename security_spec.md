# Security Specification — Crestview XI Cricket Club

## 1. Data Invariants
1. **Public Non-PII Catalog**: `teamProfile`, `players`, `matches`, and `liveScore` contain zero PII (no emails, phone numbers, or addresses) and require `isPublic == true` for public `get`/`list` access.
2. **Verified Admin Writes**: All mutations (`create`, `update`, `delete`) require an authenticated, email-verified administrator matching either the bootstrapped admin email (`ygyan0804@gmail.com` with `email_verified == true`) or a document in `/admins/{uid}`.
3. **Strict Schema Enforcement**: Every write passes its `isValid[Entity]` helper enforcing `hasAll`, `hasOnly`, exact types, numeric ranges, array size caps, enum allowlists, and `updatedBy == request.auth.uid`.
4. **Server Timestamp Integrity**: Every `updatedAt` / `createdAt` field must equal `request.time`.
5. **Path Variable Hardening**: Single-document operations validate `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, max length 128).
6. **RBAC Isolation**: `/admins/{userId}` can never be listed publicly and only the owner or verified bootstrapped admin can read their own record.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Anonymous `setDoc` on `/liveScore/current` with `runs: 999`.
2. **Unverified Admin Email Spoof**: Signed-in user with `email: "ygyan0804@gmail.com"` and `email_verified: false` updating `/teamProfile/club`.
3. **Non-Admin Player Injection**: Verified regular user creating `/players/hack-1`.
4. **Shadow Field Injection**: Admin writing `/players/p1` with extra ghost field `isVerified: true`.
5. **ID Poisoning**: Admin creating `/players/bad$id with spaces and 200+ chars...`.
6. **Negative / Out-of-Bounds Wickets**: Admin updating `/liveScore/current` with `wickets: 15` (exceeds max 10).
7. **Unbounded Array Bomb**: Admin updating `/liveScore/current` with `recentBalls` array of length 50 (max 12).
8. **Type Poisoning**: Admin updating `/matches/m1` with `format: "100BALL"` (not in enum) or `isHome: "yes"`.
9. **Spoofed UpdatedBy UID**: Admin creating `/players/p2` with `updatedBy: "someone-else-uid"`.
10. **Client-Forged Timestamp**: Admin updating `/liveScore/current` with `updatedAt: new Date('2020-01-01')` instead of `serverTimestamp()`.
11. **Private Read Attempt**: Unauthenticated `getDoc` on `/admins/some-uid` or listing `/admins`.
12. **Hidden Document Scrape**: Unauthenticated `getDoc` on a `/players/draft` document where `isPublic == false`.
