---
name: x509-san-and-eku-validation
description: Enforce strict X.509 Subject Alternative Name, Extended Key Usage, and Basic Constraints checks.
---

# X.509 SAN, EKU, and Chain Validation Checklist

## Subject Alternative Name (SAN)

- Always match hostnames against `dNSName` or `iPAddress` entries in the **SAN** extension, never against the legacy Subject Common Name (`CN`). Modern TLS stacks (RFC 6125, Go, BoringSSL, Node.js OpenSSL 3) ignore `CN` when SAN is absent.
- Reject multi-label wildcards (`*.*.example.com`) and partial-label wildcards where policy forbids them. A wildcard `*.example.com` matches `api.example.com` only, never `a.b.example.com` or `example.com`.
- For IP-addressed services, encode the address as an `iPAddress` SAN entry rather than a `dNSName`.

## Extended Key Usage (EKU) and Key Usage

- **Server leaf certificates**: require `Key Usage = digitalSignature` (plus `keyEncipherment` only for legacy RSA key exchange) and `Extended Key Usage = id-kp-serverAuth` (`1.3.6.1.5.5.7.3.1`).
- **mTLS client leaf certificates**: require `Extended Key Usage = id-kp-clientAuth` (`1.3.6.1.5.5.7.3.2`). Reject certificates carrying only `serverAuth` on client authentication endpoints.
- **Leaf Basic Constraints**: verify `CA:FALSE`. Never issue leaf keys with `CA:TRUE`.

## Intermediate CA Constraints

- Enforce `Basic Constraints = critical, CA:TRUE, pathlen:0` on issuing intermediates that should not delegate further sub-CAs.
- Use **Name Constraints** (`permittedSubtrees`) on private intermediate CAs so a compromised internal issuing CA cannot sign valid certificates for arbitrary external domains.
- Send the leaf plus all required intermediates in order, and omit the self-signed root from the wire handshake to save bytes and avoid confusing strict verifiers.
