---
name: firestore-security-rules-and-emulator-tests
description: Prevent public database leaks and privilege escalation in Firebase Firestore by enforcing field-level rules and testing allow/deny cases in the Emulator.
---
# Firestore Security Rules & Emulator Verification

## Authorization Standards
- Never ship open test-mode rules (`allow read, write: if true;`) or broad `request.auth != null` rules without tenant/owner checks in `firestore`.
- Enforce strict field allowlists and immutable fields on `create`/`update` using `request.resource.data.keys().hasOnly([...])` and `request.resource.data.diff(resource.data).affectedKeys().hasOnly([...])` so users cannot inject `role: 'admin'` or mutate `ownerId`.
- Gate every deploy in CI with `@firebase/rules-unit-testing` running positive and negative assertions against the local Firestore Emulator.
