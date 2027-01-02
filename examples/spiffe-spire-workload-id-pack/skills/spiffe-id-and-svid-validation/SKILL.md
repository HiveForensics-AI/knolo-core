# SPIFFE ID Grammar and SVID Verification Rules

SPIFFE replaces static long-lived secrets with short-lived cryptographic workload identities (`spiffe://<trust-domain>/<workload-path>`). Validation shortcuts defeat mTLS and JWT authentication.

## Strict SPIFFE ID parsing

- Validate scheme (`spiffe://`), lowercase ASCII `trust-domain` (`[a-z0-9._-]`), non-empty path segments, NO `.` or `..` segments, NO trailing slash, NO query (`?`), NO fragment (`#`), NO userinfo (`@`), and NO percent-encoding tricks.
- In X.509-SVID verification:
  1. Verify the certificate chain against the exact Trust Bundle for the peer's trust domain.
  2. Enforce EXACTLY ONE URI SAN containing a valid SPIFFE ID (reject leaf certs with multiple URI SANs or missing URI SAN).
  3. Authorize the peer by exact SPIFFE ID (or explicit prefix/allowlist) rather than trusting any certificate signed by the same trust domain CA!

## JWT-SVID audience and replay boundaries

- Always validate `aud` strictly against the receiving service's own SPIFFE ID or explicit audience URI, enforce short TTLs (minutes, not hours), and prefer X.509-SVID mTLS over JWT-SVID whenever direct TLS termination is possible because JWT-SVIDs are bearer tokens susceptible to replay if intercepted.
