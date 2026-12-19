# Verifiable Credentials data model (W3C VC 2.0)

A Verifiable Credential (VC) is a set of claims made by an issuer about a subject,
packaged so a holder can present it and a verifier can check it. This note is an
original summary of the W3C Verifiable Credentials Data Model 2.0.

## Roles

- **Issuer**: creates and signs the credential.
- **Holder**: receives it and presents it.
- **Verifier**: checks the presentation and decides what it proves.
- **Subject**: the entity the claims are about (sometimes the holder).

A subject is not automatically the holder: a credential about Alice can be presented
by Bob unless the verification policy checks binding.

## Structure

A credential is a JSON(-LD) object with:

- `@context` (VC 2.0 makes it optional in some forms),
- `type` including `VerifiableCredential`,
- `issuer` (URI or object with `id`),
- `validFrom` / `validUntil`,
- `credentialSubject` (one or more claim objects, each with an `id`),
- `credentialStatus` (optional revocation pointer),
- `proof` or a JOSE/COSE envelope.

A **presentation** wraps one or more credentials plus a `holder` and its own proof.

## Proof formats

VC 2.0 is proof-format agnostic: Data Integrity proofs (embedded), JOSE (`vc-jwt`),
COSE (CBOR), and SD-JWT for selective disclosure. Each format has its own canonicalization
and signing input, so a verifier must implement the one it is given.

## Status and validity

`validFrom`/`validUntil` bound time. `credentialStatus` points at a status list or
revocation registry that must be checked: an unexpired credential can be revoked.
A verifier that checks only the signature and not the status accepts revoked claims.

## What verification means

Verification answers "is this credential intact and signed by the issuer for this
format?" It does not answer "is the claim true" or "should I trust the issuer". A
verification policy decides trust, and that policy is application-specific.
