---
name: dkim-signing-and-srs-forwarding
description: Authenticate outbound domain mail and preserve SPF pass rates on forwarded addresses.
---
# Transport DKIM Signing & SRS Envelope Rewriting

## Operational Guidance
- Configure dkim_domain, dkim_selector, dkim_private_key, and dkim_canon = relaxed on remote_smtp transports with 0640 root:Debian-exim key permissions.
- Enable native Exim SRS (Sender Rewriting Scheme) on forwarding routers so external forwarders do not fail SPF alignment at destination MX servers.
