# Password Verification and Upgrade

## Hazard

Login endpoints leak account existence and hash details through response text
and response time. Old hashes can remain forever, and a leaked database can
be replayed immediately if password reset and session revocation are weak.

## Verification

1. Compare derived keys with a constant-time comparison. Never use ordinary
   string equality for authentication secrets.
2. When a username is unknown, verify the submitted password against a fixed
   dummy hash with the same cost so timing does not reveal existence. Return
   the same generic error for unknown user, wrong password, and locked account.
3. Rehash on the next successful login when the stored algorithm, parameters,
   or pepper version is below the current policy. Keep the password in memory
   only for that request and never persist it.
4. Give reset tokens at least 128 bits of cryptographic entropy. Store only
   the token hash, make each token single-use with a short time-to-live, and
   invalidate all active sessions and older reset tokens on reset.
5. Require strong authentication on password change, email change, and
   account recovery. Do not let recovery bypass the hashing policy or reveal
   the new password over a side channel.

## Upgrade checklist

- Current algorithm and cost parameters are recorded on each hash.
- The login path can migrate a hash after successful verification.
- Sessions carry a version or revocation timestamp so a reset can cut off old
  sessions.
- Logs record the authentication decision and reason code, not the password or
  hash contents.
