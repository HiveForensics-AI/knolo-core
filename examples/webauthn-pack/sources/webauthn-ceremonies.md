# WebAuthn ceremonies (Level 2)

WebAuthn lets a web application (the Relying Party, RP) register and authenticate a
public-key credential held by an authenticator. This note is an original summary of
the W3C WebAuthn Level 2 ceremonies.

## Registration

1. The RP calls `navigator.credentials.create()` with `PublicKeyCredentialCreationOptions`:
   `rp: { id, name }`, `user: { id, name, displayName }`, `challenge` (random bytes),
   `pubKeyCredParams` (for example `-7` ES256, `-257` RS256), `timeout`,
   `attestation`, and optionally `authenticatorSelection`, `excludeCredentials`.
2. The authenticator creates a key pair, returns a `PublicKeyCredential` with an
   `attestationObject` (CBOR) and `clientDataJSON`.
3. The RP verifies and stores the credential id and public key.

The RP ID is a domain (or a registrable suffix) and scopes the credential: a credential
for `example.com` cannot be used for `evil.com`, and subdomains can be included.

## Authentication

1. The RP calls `navigator.credentials.get()` with `challenge`, `rpId`, `allowCredentials`
   (empty for discoverable credentials), `userVerification`, `timeout`.
2. The authenticator signs `authenticatorData || SHA-256(clientDataJSON)` with the
   credential's private key.
3. The RP verifies the signature with the stored public key and checks the flags.

## What is signed

```
authData = rpIdHash(32) || flags(1) || signCount(4) [|| attestedCredentialData] [|| extensions]
clientDataJSON = { type, challenge, origin, crossOrigin, ... }
signature over authData || sha256(clientDataJSON)
```

`rpIdHash` is SHA-256 of the RP ID string. The challenge binds the ceremony to the
session; the origin binds it to the web origin.

## Levels and passkeys

- Platform authenticators (Touch ID, Windows Hello) vs roaming (USB key).
- Discoverable credentials ("passkeys") store the user handle and allow username-less
  login. Synced passkeys (iCloud, Google) set the `BE` (backup eligible) and `BS`
  (backup state) flags.

WebAuthn Level 3 adds more JSON-friendly structures, but the cryptographic ceremony is
the same.
