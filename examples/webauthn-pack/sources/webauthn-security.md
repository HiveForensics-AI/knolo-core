# WebAuthn security properties and pitfalls

This note is an original summary of the security considerations in WebAuthn Level 2
section 8, plus the operational lessons from passkey deployments.

## Why it resists phishing

The authenticator signs `rpIdHash` and the RP checks `origin`. A credential registered
at `example.com` is cryptographically unusable at `example.com.evil.net`, and the
browser will not even offer it. Compare with passwords, which a user can type into a
lookalike domain.

## RP ID scoping

- RP ID must be equal to, or a registrable suffix of, the origin's host. `login.example.com` can use RP ID `example.com`, and then a credential is valid for every subdomain. Choose the narrowest RP ID you can.
- An `eTLD+1` RP ID (`com`) is rejected by browsers.
- Changing the RP ID later invalidates every credential.

## Origin checks

Browsers set `origin`; a native app or a proxy may set something unexpected. Allowlist exact origins, including port and scheme, and do not accept `null`.

## User presence vs verification

`UP` means someone touched the key; `UV` means the user was verified (PIN, biometric). A high-value action should require `UV`. `userVerification: "discouraged"` lets the authenticator skip it.

## Backup flags and passkeys

`BE` (backup eligible) and `BS` (backup state) tell you a credential may be synced. Synced passkeys break the "cloned authenticator" signal from `signCount`, and they move trust to the sync provider (Apple, Google, Microsoft). Decide whether that is acceptable for your risk.

## Registration policy

- Require `residentKey` if you want username-less login.
- `excludeCredentials` prevents re-registering the same authenticator for one account.
- `user.id` must be opaque and stable, not an email or a name, and at most 64 bytes.
- `timeout` is a hint; enforce your own challenge expiry.

## Recovery

Passkeys remove the password, but account recovery becomes the weakest link. A recovery email that can reset the account undoes the phishing resistance. Design recovery deliberately.

## Challenge handling

Store the challenge server-side keyed by session, expire it, and consume it once. A challenge that can be reused enables replay.
