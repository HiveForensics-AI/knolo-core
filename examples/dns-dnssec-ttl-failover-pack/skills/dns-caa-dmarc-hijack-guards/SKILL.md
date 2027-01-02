---
name: dns-caa-dmarc-hijack-guards
description: Blocking subdomain takeover by removing dangling CNAMEs, restricting issuers with CAA, and enforcing registrar transfer locks.
---

# DNS CAA Records, Dangling CNAME Prevention & Registrar Lock

## Domain Security Hygiene
- Delete DNS CNAME/ALIAS records *before* deprovisioning cloud buckets, CDNs, or PaaS apps so attackers cannot claim the freed target and perform subdomain takeover.
- Publish explicit `CAA` records limiting authorized TLS certificate authorities and enable registrar-level transfer locks with hardware-key MFA.
