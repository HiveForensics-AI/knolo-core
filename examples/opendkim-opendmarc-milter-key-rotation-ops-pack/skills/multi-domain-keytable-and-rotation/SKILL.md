---
name: multi-domain-keytable-and-rotation
description: Sign outbound mail for dozens of domains and rotate 2048-bit DKIM selectors cleanly.
---
# Multi-Domain KeyTable & Zero-Downtime Selector Rotation

## Operational Guidance
- Manage domains via KeyTable, SigningTable, and ExternalIgnoreList/InternalHosts with Mode sv and Canonicalization relaxed/simple, keeping private keys 0600 opendkim:opendkim.
- Rotate DKIM selectors by publishing the new DNS TXT record 48h early, switching KeyTable to the new selector, and keeping the old DNS TXT record live for 7 days for queued/forwarded mail.
