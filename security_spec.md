# Security Specification & Hardened Firestore Rules Verification

## 1. Data Invariants
1. **Default-Deny Catch-All**: No collection outside explicitly defined match blocks may be read or written.
2. **Draft & Soft-Deleted Article Isolation**: Unauthenticated or non-staff users may only `get` or `list` articles where `status == 'PUBLISHED'` and `deletedAt == null`.
3. **Author Workflow Boundary**: Users with role `AUTHOR` may only create or edit their own articles (`authorUid == request.auth.uid`) and may never transition status to `PUBLISHED`, `SCHEDULED`, or `ARCHIVED`.
4. **Privilege Escalation Prevention**: `users/{uid}` contains no `role` field; RBAC roles live exclusively in `roles/{uid}`, writable only by `SUPER_ADMIN` or `ADMINISTRATOR` (restricted to `EDITOR` and `AUTHOR` for `ADMINISTRATOR`).
5. **Social Privacy Gate**: Public reads on `socialActivities` require `status == 'PUBLISHED'`, `deletedAt == null`, and `publicationConsentConfirmed == true`.
6. **PII Isolation**: `users/{uid}` and `contactMessages/{messageId}` are strictly restricted so non-owners/non-admins cannot read personal emails or messages.
7. **Append-Only Audit Trail**: `auditLogs/{logId}` denies all `update` and `delete` operations.
8. **Tamper-Resistant View Counter**: `articleViewDaily/{viewId}` only allows public `create` (`count == 1`) and `update` (`count == existing.count + 1`) when `viewId == articleId + '__' + dateKey` and the target article is `PUBLISHED` with `deletedAt == null`.
9. **Atomic Super Admin Bootstrap**: `/system/bootstrap` creation requires an atomic `writeBatch` creating `/roles/{uid}` with `role == 'SUPER_ADMIN'` and `active == true` (`getAfter()`), and forbids all updates/deletes.
10. **Strict Media URL & Contact Payload Validation**: `media.url` only accepts `https://` URLs or bounded `data:image/(jpeg|png|webp|avif);base64,...` URIs; `contactMessages` enforces valid email format and immutable sender fields.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Yield PERMISSION_DENIED)
1. Unauthenticated read of `articles` with `status == 'DRAFT'`.
2. Unauthenticated `list` of `articles` without `status == 'PUBLISHED'` filter.
3. Authenticated `AUTHOR` attempting to `create` an article with `status: 'PUBLISHED'`.
4. Authenticated `AUTHOR` attempting to `update` another author's article (`authorUid != request.auth.uid`).
5. Authenticated `AUTHOR` attempting to `create` or `update` `roles/{uid}` to grant themselves `SUPER_ADMIN`.
6. Authenticated `ADMINISTRATOR` attempting to assign `role: 'SUPER_ADMIN'` in `roles/{uid}`.
7. Signed-in user attempting non-atomic `system/bootstrap` creation without matching `roles/{uid}` `SUPER_ADMIN` batch write (or re-creating an already claimed bootstrap).
8. Public visitor attempting to `get` or `list` `contactMessages`.
9. Public visitor attempting to `read` `socialActivities` where `publicationConsentConfirmed == false`.
10. Authenticated staff attempting to `delete` or `update` an entry in `auditLogs`, or upload `media` with `javascript:`/`http://` URL.
11. Unauthenticated client attempting to `create`/`update` `articleViewDaily` targeting a `DRAFT` article, mismatched `viewId`, or `count: 99999` (must be `+1`).
12. Any user injecting a 2KB malformed ID string or unknown shadow field (`isAdmin: true`) into `articles` or `users`.
