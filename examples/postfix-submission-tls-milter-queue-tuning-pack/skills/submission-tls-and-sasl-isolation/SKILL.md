---
name: submission-tls-and-sasl-isolation
description: Separate authenticated client submission from port-25 MX intake and prohibit plaintext authentication.
---
# Submission/Submissions TLS & SASL Relay Isolation

## Operational Guidance
- Disable smtpd_sasl_auth_enable on port 25 and permit AUTH exclusively on ports 587 (STARTTLS) and 465 (implicit TLS via smtpd_tls_wrappermode=yes) with smtpd_tls_auth_only=yes.
- Set smtpd_sender_login_maps with reject_sender_login_mismatch so authenticated accounts cannot spoof arbitrary From envelope addresses.
