# Using Certificate Transparency safely

This note is an original summary of the trust model and operational pitfalls around
CT (RFC 6962 section 4 to 6, and how SCTs are checked in TLS).

## Signed Certificate Timestamp (SCT)

A CA submits a certificate to a log and gets an SCT: a promise that the certificate
will be in the log by a given time. The SCT is signed by the log:

```
SignedCertificateTimestamp = sign(version || signature_type || timestamp ||
                                   entry_type || certificate_hash)
```

A client checks that the SCT's log is one it trusts, the signature is valid, and the
timestamp is plausible. An SCT is not an inclusion proof: it is a promise. The actual
inclusion proof is checked by monitors and auditors later.

## Trust model

- **Logs are not trusted individually.** A misbehaving log can create a split view.
- **Monitors are the detectors.** Without monitors, a log can hide a certificate
  from the client that would reject it.
- **Clients pin logs.** A client that accepts any log accepts a log the attacker runs.

## Pitfalls

- Accepting an SCT for a *different* certificate (hash mismatch is not checked) lets
  an attacker pair a valid SCT with their certificate.
- Accepting a proof without checking `tree_size` against the head the client stored
  means the proof can be for another tree.
- Replaying an old tree head without a timestamp check hides recent entries.
- Treating a consistency proof failure as a warning instead of a fatal split-view
  signal defeats the point.
- Parsing lengths without bounds: a proof list length is attacker-controlled.
- Comparing the root without checking that the tree is non-empty.

## Relationship to Knolo receipts

Both are append-only, hash-linked integrity structures, and both share the same rule:
the verifier must recompute the root from the bytes it was given and compare it to a
head it already trusts. A proof that is merely "well formed" proves nothing.
