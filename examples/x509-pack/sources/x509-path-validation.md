# Path validation (RFC 5280 section 6)

Path validation decides whether a chain from a leaf certificate to a trust anchor is
acceptable for a purpose at a time. This note is an original summary.

## Inputs

- The prospective certificate path (leaf, intermediates, anchor).
- The trust anchor(s), with optional name and policy constraints.
- The initial policy set, `initial-permitted-subtrees`, `initial-excluded-subtrees`.
- The current time and the required `keyUsage`/`extendedKeyUsage` purpose.

## Basic algorithm

For each certificate from the anchor down to the leaf:

1. **Signature**: verify the certificate's signature with the previous certificate's
   public key (or the anchor's).
2. **Validity**: `notBefore <= now <= notAfter`.
3. **Name chaining**: the `issuer` of this certificate is the `subject` of the parent
   (name comparison is of the DER-encoded Name).
4. **Basic constraints** (for CA certs): `CA:TRUE`; `pathLenConstraint` limits how many
   non-self-issued intermediates may follow.
5. **Key usage**: a CA cert needs `keyCertSign`; the leaf needs the usage the purpose
   requires (`digitalSignature` for serverAuth, etc.).
6. **Extended key usage**: if present, it must include the required purpose
   (`serverAuth` for TLS servers). A CA with an EKU restricts its subtree.
7. **Name constraints**: permitted/excluded subtrees apply to SANs and subject names
   of every certificate below.
8. **Critical extensions**: any unknown critical extension is fatal.
9. **Revocation**: check CRL or OCSP per the policy (soft-fail is a policy choice).
10. **Policy processing**: certificate policies, mapping, and any policy constraints.

## Anchor selection

The trust anchor is configured by the application. A chain that ends in a self-signed
certificate that is *not* in the trust store has not been validated.

## Purpose

The same chain can be valid for `clientAuth` and invalid for `serverAuth`. Pass the
intended purpose to the validator.

## Common validator return values

`valid`, `expired`, `untrusted root`, `path length exceeded`, `name constraints`,
`revoked`, `unknown critical extension`, `hostname mismatch` (a separate step).
