# Verifying a Verifiable Credential

This note is an original summary of the verification rules in VC 2.0 and the
security considerations that follow from them.

## Verification checklist

1. **Well-formed**: the document parses, has a `type` array containing
   `VerifiableCredential`, and a `credentialSubject`.
2. **Issuer identified**: `issuer` resolves to an id, and the key used to verify
   belongs to that issuer (key discovery must be authenticated: HTTPS or DID).
3. **Proof format**: exactly one supported proof/envelope; reject a document with
   several proofs if the policy expects one, or require all of them to verify.
4. **Signature over the right bytes**: Data Integrity uses a canonicalization
   algorithm named in the proof (`eddsa-rdfc-2022`, `ecdsa-jcs-2019`); JOSE uses the
   JWS signing input; COSE uses `Sig_structure`. Re-encoding the document before
   verifying changes the bytes.
5. **`proofPurpose`**: `assertionMethod` for a credential, `authentication` for a
   presentation. A proof made for another purpose must not be accepted.
6. **Challenge and domain** for presentations: the verifier's nonce must be signed,
   or the presentation can be replayed.
7. **Time**: `validFrom <= now < validUntil`, with clock skew handled explicitly.
8. **Status**: check `credentialStatus` against the issuer's status list.
9. **Subject binding**: if the claim is about the holder, check that the holder
   controls the subject id or the key.

## Security considerations

- **Issuer trust is a policy, not a signature.** A valid signature from an unknown
  issuer proves only that the issuer signed it.
- **Selective disclosure.** SD-JWT and BBS hide individual claims; a verifier must
  check the disclosure digests, not just the outer signature.
- **Replay.** A presentation without a challenge can be replayed by anyone who saw it.
- **Correlation.** Stable subject ids let verifiers link presentations; unlinkable
  identifiers are a privacy choice.
- **Revocation.** Status checks can leak which credential is being checked; status
  lists batch them.
- **JSON-LD pitfalls.** A remote `@context` can change how terms expand; pin and cache
  contexts, or an attacker chooses the meaning of your fields.

## Relationship to receipts

A Knolo receipt is an integrity check over a local query. It does not mean a claim is
proven, and a VC signature does not either: both bind bytes, and both leave truth and
trust to a separate decision.
