---
name: acl-ratelimiting-and-relay-hardening
description: Stop compromised accounts from burning server IP reputation using Exim ACL ratelimit rules.
---
# ACL Rate Limiting, Submission Auth & Open-Relay Guards

## Operational Guidance
- Restrict relay_from_hosts strictly to loopback/trusted internal networks and require TLS (tls_advertise_hosts + auth_advertise_hosts = ${if def:tls_in_cipher {*}}) before offering SMTP AUTH.
- Add per-authenticated-user ratelimit rules in acl_smtp_mail/acl_smtp_rcpt with freeze or defer actions so compromised mailbox credentials cannot blast spam.
