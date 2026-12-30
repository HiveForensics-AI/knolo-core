---
name: acme-tls-and-oauth-admin-lockdown
description: Automate ACME TLS certificates in Stalwart and isolate the management API/UI behind VPN/mTLS.
---
# Automated ACME TLS & Admin Interface Lockdown

## Operational Guidance
- Use Stalwart native ACME TLS automation for SMTP/IMAP/JMAP listeners and verify OCSP stapling and cipher suites regularly against strict TLS 1.2/1.3 baselines.
- Bind the Stalwart admin HTTP management interface strictly to localhost or an internal VPN subnet with strong rotated admin credentials and Prometheus metrics scraping.
