# Verifying a WebAuthn response

This note is an original summary of the server-side verification steps in WebAuthn
Level 2 section 7.1 and 7.2. A server that skips any of them has a bypass.

## Registration verification

1. `type` in `clientDataJSON` is `webauthn.create`.
2. `challenge` equals the challenge stored for this session (constant-time compare).
3. `origin` equals the expected origin (scheme, host, port), or is in an allowlist.
4. `rpIdHash` equals SHA-256 of the RP ID.
5. Flags: `UP` (user present) is set. If the RP required `UV`, `UV` is set.
6. If `AT` (attested credential data) is set, parse `aaguid`, `credentialIdLength`,
   `credentialId`, and the COSE public key.
7. The credential id is not already registered to another user.
8. `attestationObject` CBOR parses to `{ fmt, attStmt, authData }`, and if
   `attestation` was requested, the attestation statement verifies (or the policy
   allows `none`).
9. The RP stores `credentialId`, public key, signCount, and user handle.

## Authentication verification

1. `type` is `webauthn.get`.
2. `challenge` matches the session.
3. `origin` matches.
4. `rpIdHash` matches.
5. Flags: `UP` set, `UV` if required.
6. Look up the credential by id and user.
7. Verify the signature over `authData || sha256(clientDataJSON)` with the stored
   public key and the algorithm from the stored COSE key.
8. `signCount`: if both stored and new are > 0 and the new one is <= the stored one,
   the authenticator may be cloned. Synced passkeys (BE) can legitimately have a
   constant counter: decide per policy, do not silently ignore.

## Attestation

`fmt: "none"` means no attestation. `packed`, `fido-u2f`, `tpm`, `android-key`,
`apple` have their own statement checks. Attestation proves the authenticator model
only if you trust the attestation root and the aaguid; a self attestation does not.
Most consumer services accept `none` and rely on the phishing resistance of the
ceremony.

## Data parsing

`clientDataJSON` is raw UTF-8 JSON, not base64. The browser returns it as an
`ArrayBuffer` in the JSON form of the credential. Do not decode with a lenient parser:
duplicate keys or trailing data in `clientDataJSON` have caused bypasses.
