# Decentralized identifiers and key binding

A Verifiable Credential names its issuer by identifier. In decentralized settings that
identifier is a DID, and the credential is only as trustworthy as the key material the
DID resolves to. This note is an original summary of the DID Core 1.0 data model.

## DID syntax

`did:<method>:<method-specific-id>`, for example `did:key:z6Mk...` or
`did:web:example.com`. The method defines how the DID is resolved.

## DID document

Resolution returns a document with:

- `id` matching the DID,
- `verificationMethod` entries: `id`, `type`, `controller`, and public key material,
- `authentication`, `assertionMethod`, `keyAgreement` relationship arrays that
  reference those methods by id.

A proof is valid for a purpose only if the key it used is listed under the matching
relationship.

## did:key

`did:key` embeds the public key in the identifier (multibase/multicodec), so resolution
is local and needs no network. `did:web` resolves over HTTPS from the domain, so
transport security and domain control are the trust anchor.

## Key binding pitfalls

- The `id` in the resolved document must equal the requested DID. A resolver that
  returns another document enables substitution.
- A key referenced by `authentication` is not automatically valid for
  `assertionMethod`; check the relationship for the proof purpose.
- `controller` can point at another DID; follow the chain deliberately or reject it.
- Resolution over HTTPS must verify TLS and the exact domain, and should cache
  immutably (a key change should not silently rewrite history).
- Key rotation means old proofs fail unless the verifier uses the key that was valid
  at signing time or the issuer publishes a rotation record.

## Why it matters for packs

A Knowledge Pack that names a DID issuer must pin either the DID document digest or a
key, because resolving the DID at verify time lets the issuer's current key decide
whether an old attestation verifies.
