# Challenge Binding, `rpIdHash`, and `signCount` Anomaly Handling

Phishing resistance in FIDO2/CTAP2 rests completely on cryptographic binding of the signed assertion to the exact Relying Party ID, origin, and single-use server challenge.

## Mandatory server-side assertion verification steps

1. Verify `clientDataJSON.type === "webauthn.get"` (or `"webauthn.create"` for registration), `clientDataJSON.challenge` matches a server-stored >= 128-bit random challenge (invalidated immediately on first attempt or short TTL <= 5 minutes), and `clientDataJSON.origin` matches your exact expected HTTPS origin (scheme + host + port).
2. Verify `authenticatorData.rpIdHash` equals `SHA-256(expectedRpId)` byte-for-byte in constant time!
3. Verify the cryptographic signature over `authenticatorData || SHA-256(clientDataJSON)` using the stored COSE public key and pinned algorithm (`ES256` / `EdDSA` / `RS256`).
4. Check `signCount`: if BOTH stored `signCount > 0` OR received `signCount > 0`, require `receivedSignCount > storedSignCount` — a non-increasing non-zero counter signals potential hardware key cloning or state rollback and should quarantine the credential for review.
