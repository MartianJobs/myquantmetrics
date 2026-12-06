# Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` and its subcollections (`positions`, `journal`, `drawings`) belongs strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. Every document contains an explicit `userId` matching `request.auth.uid`, immutable after creation.
3. Server timestamps (`createdAt == request.time` on create, `updatedAt == request.time` on update, `createdAt` immutable on update) are enforced on every collection.
4. Closed hypothetical positions (`status == 'CLOSED'`) are terminally locked and cannot be reopened.
5. All string fields enforce bounded `.size()` constraints and enum fields enforce strict allowlists; extra shadow keys are blocked via `hasOnly()`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/users/uid1/positions/pos1` -> Rejected (`request.auth == null`).
2. Unverified email user writing `/users/uid1` -> Rejected (`email_verified != true`).
3. Cross-tenant identity spoofing: `uid2` creating `/users/uid1/journal/j1` -> Rejected (`userId != request.auth.uid`).
4. Payload UID spoofing: `uid1` creating `/users/uid1/journal/j1` with `{ userId: "uid2", ... }` -> Rejected (`data.userId == request.auth.uid`).
5. Shadow field injection: creating `PaperPosition` with `{ ..., isAdmin: true }` -> Rejected (`keys().hasOnly(...)`).
6. Oversized ID poisoning: writing `/users/uid1/drawings/<200-char-invalid-id>` -> Rejected (`isValidId()`).
7. Oversized thesis payload: writing `JournalEntry` with `thesis.size() > 4000` -> Rejected.
8. Client-forged timestamp: creating `UserProfile` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> Rejected.
9. Immutable field mutation: updating `createdAt` or `userId` on an existing `PaperPosition` -> Rejected.
10. Terminal state shortcutting: updating a `CLOSED` `PaperPosition` back to `status: "OPEN"` -> Rejected.
11. Invalid enum poisoning: creating `PaperPosition` with `side: "MARGIN_100X"` -> Rejected.
12. Negative/zero quantity poisoning: creating `PaperPosition` with `quantity: -5` -> Rejected.
