---
name: certificate-expiry-alerting-and-crl
description: Design certificate expiry thresholds, short-lived lifetimes, and revocation strategies that fail closed.
---

# Certificate Expiry Alerting and Revocation Strategy

## Lifetime and Renewal Budgets

- Renew automated certificates at **1/3 remaining lifetime** (for example, renew a 90-day certificate at 30 days remaining; renew a 24-hour workload certificate at 8 hours remaining).
- Configure tiered alerts based on remaining lifetime:
  - **30 days**: warning ticket for manual or semi-automated external certs.
  - **14 days**: high-priority alert if automated renewal has not succeeded.
  - **7 days**: page on-call; verify ACME/PKI responder health, DNS-01/HTTP-01 challenge path, and disk/permission errors.
  - **72 hours**: incident severity; prepare emergency manual issuance.

## Revocation Trade-offs

- **Short-lived certificates (24h-7d)** issued via ACME or SPIFFE/SPIRE are the most reliable defense because expiry bounds compromise without relying on online revocation checks.
- **CRL (Certificate Revocation List)**: cache CRLs locally with strict `nextUpdate` freshness bounds; avoid unbounded CRL sizes in high-churn internal PKIs.
- **OCSP**: avoid soft-fail online OCSP calls from latency-sensitive services; if OCSP is required, use **OCSP Stapling** with `Must-Staple` only when the edge proxy is verified to refresh staples well before expiry.

## Post-Deployment Verification

- Probe the live socket after reload (not just the file on disk) to confirm the serving process loaded the new serial number, `notBefore`, `notAfter`, and full intermediate chain.
- Verify system clock skew via NTP/chrony; a skewed clock causes premature `CERT_NOT_YET_VALID` or `CERT_HAS_EXPIRED` failures even when certificates are valid.
