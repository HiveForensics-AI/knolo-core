---
name: managesieve-and-imaps-tls-verification
description: Connect Roundcube cleanly to Dovecot ManageSieve and enforce TLS certificate validation.
---
# ManageSieve Plugin & Verified IMAPS/Submission Upstream

## Operational Guidance
- Point imap_host and smtp_host to tls:// or ssl:// endpoints with verify_peer = true rather than disabling certificate verification on local mail proxies.
- Enable the managesieve plugin with per-user filter scripts stored on Dovecot and validate password-plugin drivers use least-privilege DB/SQL procedures.
