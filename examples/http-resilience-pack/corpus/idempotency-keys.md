# Idempotency Keys for Non-Safe HTTP Mutations

- Never blindly retry `POST` or `PATCH` mutations without an `Idempotency-Key` header.
- Generate a unique high-entropy key (UUIDv4 or 128-bit random token) per logical operation before the first network attempt, and reuse that exact key across retries of the same operation.
- Server-side handlers must persist the key, a canonical request fingerprint, and the final response status/body in an atomic transaction before committing side effects.
- If the same `Idempotency-Key` arrives with a different payload fingerprint, fail closed with `422 Unprocessable Content` (or `409 Conflict`) instead of replaying a mismatched response.
- Expire stored idempotency records only after the maximum client retry window plus clock skew (typically 24 hours minimum).
