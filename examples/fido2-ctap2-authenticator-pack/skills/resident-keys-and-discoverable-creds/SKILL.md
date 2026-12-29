# Discoverable Credentials (Resident Keys) and Sync Flags

CTAP2 distinguishes server-side (non-discoverable) credentials from client-side discoverable credentials (resident keys / passkeys) stored directly on the authenticator.

## Enrollment and lifecycle invariants

- Set `residentKey: "required"` (CTAP2 `rk: true`) for username-less passkey login flows; remember hardware security keys have finite resident-key slots (commonly 25–100 credentials), whereas synced platform passkeys support virtually unlimited credentials.
- Pass `excludeCredentials` during `authenticatorMakeCredential` so users cannot accidentally overwrite an existing discoverable credential for the same `(rpId, user.id)` on the same hardware authenticator!
- Inspect authenticator data flags `BE` (Backup Eligible, bit 3) and `BS` (Backup State, bit 4) at registration AND authentication:
  - High-assurance enterprise policies requiring hardware-bound non-exportable keys MUST enforce `BE === 0` at registration and reject credentials whose `BE` flag flips unexpectedly.
  - Note that synced passkeys (`BE === 1`, `BS === 1`) legitimately keep `signCount === 0` across devices!
