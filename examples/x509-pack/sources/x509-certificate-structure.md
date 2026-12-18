# X.509 certificate structure (RFC 5280)

An X.509 certificate binds a subject name to a public key with a signature from an
issuer. This note is an original summary of RFC 5280 section 4.1.

## Certificate layout

```
Certificate ::= SEQUENCE {
  tbsCertificate       TBSCertificate,
  signatureAlgorithm   AlgorithmIdentifier,
  signatureValue       BIT STRING
}
```

The signature covers the DER encoding of `tbsCertificate`, so any change to a field
invalidates it.

## TBSCertificate fields

| Field | Notes |
| --- | --- |
| `version` | v3 (value 2) for extensions |
| `serialNumber` | unique per issuer; may be negative in old certs |
| `signature` | must equal the outer `signatureAlgorithm` |
| `issuer` | X.500 Name of the CA |
| `validity` | `notBefore`, `notAfter` (UTCTime before 2050, GeneralizedTime after) |
| `subject` | X.500 Name (may be empty if SAN is critical) |
| `subjectPublicKeyInfo` | algorithm + key |
| `issuerUniqueID`, `subjectUniqueID` | rarely used |
| `extensions` | sequence of `Extension { oid, critical, value }` |

## Important extensions

- **subjectAltName (SAN)**: DNS names, IP addresses. Hostname checking uses this, not the CN.
- **basicConstraints**: `CA:TRUE` plus optional `pathLenConstraint`.
- **keyUsage**: `digitalSignature`, `keyCertSign`, `cRLSign`, ...
- **extendedKeyUsage**: `serverAuth`, `clientAuth`, `codeSigning`, `emailProtection`.
- **nameConstraints**: permitted/excluded subtrees for a CA.
- **subjectKeyIdentifier / authorityKeyIdentifier**: chain building hints.
- **crlDistributionPoints / authorityInfoAccess**: where to find revocation and the issuer cert.
- **certificatePolicies**: OIDs for the applicable policy, including CA/B Forum ones.

## DER

Certificates are DER-encoded (definite lengths, minimal integers, sorted SETs). A
parser that accepts BER with indefinite lengths accepts a second encoding of the same
certificate, which matters if a digest is the trust anchor.
