# Secret Keys and Pepper Management

## Hazard

Password storage still depends on secrets: application pepper, encryption
keys, database credentials, and KMS root keys. A hard-coded pepper next to
the database gives no benefit after a full compromise. Rotating a pepper
without a versioned migration locks out every user.

## Controls

1. Keep any password pepper or application secret in a secret manager or
   KMS. Include a key id or version in the stored hash format so old hashes
   can be verified during rotation and rehashed to the new key.
2. Hash and encrypt are different jobs. Password hashes need no decryption;
   secrets used for API tokens or MFA seeds must be encrypted with envelope
   encryption and separated from the password table.
3. Encrypt backups and replicas with the same protection as the primary
   store. A leaked backup must not be easier to crack because it is restored
   outside production monitoring.
4. Never place passwords, reset tokens, session cookies, or full hashes in
   application logs, traces, crash reports, analytics, or error messages.
   Redact at the logger boundary rather than trusting every caller.
5. Rotate database and application credentials on a schedule and immediately
   after suspected exposure. Record who or what changed key versions.

## Questions for an audit

- Can the database administrator read the password pepper?
- Does a key rotation run without forcing every user to reset?
- Are old key versions removed only after all hashes using them are upgraded
  or after a documented sunset window?
- Do CI, local development, and staging use separate non-production secrets?
