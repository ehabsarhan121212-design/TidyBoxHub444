# TidyBoxHub Firestore Security Specification

## 1. Data Invariants
1. All documents live strictly under `/users/{userId}` and require authenticated, email-verified Firebase users (`request.auth != null && request.auth.token.email_verified == true`).
2. Every document path variable (`userId`, `ruleId`, `logId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. No document may store an `ownerId` different from `request.auth.uid` or the `{userId}` path segment.
4. `createdAt` and `updatedAt` timestamps must equal `request.time` on creation, and `createdAt` + `ownerId` are immutable on updates.
5. `UserWorkspaceSettings` bounds: `dHashThreshold` between 85 and 99; `unmatchedPolicy` strictly in `['General_Files', 'Keep_In_Root', 'Quarantine_Unsorted']`.
6. `SmartSortRulePreset` bounds: `name` 1..100 chars, `priority` 1..99, `targetCategory` 1..64 chars matching `^[a-zA-Z0-9_\-]+$`, `keywords`/`extensions`/`pathSegments` arrays strictly `<= 25` items (and element 0 validated as `string` if non-empty).
7. `OperationAuditEntry` is append-only/deletable by the owner (no in-place updates allowed), with `module` strictly in `['DEDUP', 'SORT', 'PDF', 'CLEANUP', 'VAULT', 'DRIVE']`, `description` 1..240 chars, `affectedCount >= 0`.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** to `/users/uid123`.
2. **Unverified email** (`email_verified: false`) attempting to create `/users/uid123`.
3. **Cross-tenant read/list** of `/users/otherUid/sortRules` by `uid123`.
4. **Owner spoofing on create**: writing `ownerId: "victimUid"` into `/users/uid123/sortRules/r1`.
5. **Shadow / Ghost field injection**: adding `isAdmin: true` or `role: "superadmin"` to `/users/uid123`.
6. **ID poisoning**: creating `/users/uid123/sortRules/` with a 200-char or invalid-character `ruleId` (`../../etc`).
7. **Timestamp spoofing**: supplying a backdated client timestamp (`createdAt != request.time`).
8. **Immutable field mutation**: changing `createdAt` or `ownerId` on `/users/uid123` update.
9. **Threshold out-of-range**: setting `dHashThreshold: 200` or `-5` on `/users/uid123`.
10. **Unbounded array DoS**: submitting 100 entries in `keywords` on `/users/uid123/sortRules/r1`.
11. **Array type poisoning**: submitting `[12345]` in `extensions` on `/users/uid123/sortRules/r1`.
12. **Mutating immutable audit log**: attempting `update` on `/users/uid123/operationLogs/log1`.
