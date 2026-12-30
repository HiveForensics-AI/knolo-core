---
name: dkim-dmarc-mta-sts-deliverability
description: Configure Stalwart dual Ed25519+RSA DKIM keys, strict SPF/DMARC alignment, and MTA-STS/TLS-RPT policies.
---
# Dual DKIM Signing, DMARC Alignment & MTA-STS Hardening

## Operational Guidance
- Configure Stalwart Mail Server to sign outbound mail with both RSA-2048 and Ed25519 DKIM selectors while publishing strict SPF (-all), DMARC (p=quarantine -> p=reject with rua reporting), and PTR/rDNS records matching the SMTP EHLO banner.
- Publish HTTPS MTA-STS policy files and TLS-RPT DNS records so sending relays enforce verified TLS instead of falling back silently to plaintext opportunistic SMTP.
