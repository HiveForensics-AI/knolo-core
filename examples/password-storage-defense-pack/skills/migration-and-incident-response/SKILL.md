# Migration and Incident Response

## Hazard

An authentication store changes slowly: legacy hashes, copied databases,
and forgotten test users stay behind. After a password database is exposed,
rotating only the database password leaves session cookies, reset tokens, and
reused credentials usable by the attacker.

## Migration steps

1. Inventory every hash algorithm, parameter set, pepper version, and service
   that reads the password table. Include admin consoles, batch jobs, and
   analytics extracts.
2. Prefer transparent upgrade on successful login. When policy requires an
   immediate migration, combine forced reset or an offline migration with
   explicit user notification; do not invent a weaker transition path.
3. Keep a read-only compatibility window for old hashes, log each upgrade
   outcome without secrets, and remove legacy verifiers after the window.
4. Test a restore of the database backup and verify that logins still work
   with the restored key version.

## Incident response

1. Revoke database and application credentials, rotate the pepper, and end
   active sessions so stolen cookies stop working.
2. Invalidate password reset tokens, API keys, and MFA recovery codes. Flag
   accounts whose password reuse or offline cracking risk is high.
3. Force password reset only after the new storage and rate-limit controls
   are live; otherwise the reset path becomes the weakest link.
4. Preserve audit logs and response evidence, add affected indicators to
   monitoring, and record which users were notified and when.
5. Re-run the dependency and configuration audit after recovery. A receipt
   can show integrity of stored artifacts; it does not prove passwords were
   uncompromised.
