---
name: acme-san-and-dns-deliverability-checks
description: Keep mail.example.com certificates valid across Postfix/Dovecot/Nginx and verify DNS records.
---
# ACME SAN Certificates & Full SPF/DKIM/DMARC/TLSA Setup

## Operational Guidance
- Set ADDITIONAL_SAN carefully and verify TCP/80 HTTP-01 reachability before enabling ACME, keeping SKIP_LETS_ENCRYPT=n only when reverse proxies forward /.well-known/acme-challenge.
- Configure matching PTR (rDNS), SPF, 2048-bit DKIM from mailcow UI, DMARC p=quarantine/reject, and DANE TLSA records when DNSSEC is active.
