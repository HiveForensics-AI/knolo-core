# Private CA Issuers, Intermediate Rotation & Bundle Distribution

## Zero-Downtime Internal mTLS PKI
- Never mount an offline Root CA key directly in Kubernetes; issue a shorter-lived Intermediate CA (via Vault PKI or offline HSM) to cert-manager's `CA` or `Vault` issuer.
- Use `trust-manager` (`Bundle` CRD) to distribute the active + next CA root certificates together before rotating the Intermediate CA so workloads trust both old and new leaf chains simultaneously.
- Keep `renewBefore` at least 1/3 of `duration` (e.g. `duration: 2160h`, `renewBefore: 720h` for 90-day certs; `duration: 24h`, `renewBefore: 8h` for short-lived mTLS certs) to leave generous retry runway for transient issuer downtime.\n