---
name: bind9-tsig-transfers-and-zone-checks
description: Prevent zone corruption and unauthorized AXFR leaks in BIND 9 with TSIG keys, allow-transfer restrictions, and automated named-checkzone validation.
---
# Zone Transfer Security & Pre-Deploy Validation

## Zone Integrity
- Restrict `allow-transfer` explicitly to secondary server IPs authenticated with HMAC-SHA256 `TSIG` keys (`allow-transfer { key xfer-key; };`), never `any`.
- Gate every zone edit in CI with `named-checkconf -z` and `named-checkzone -i full example.com db.example.com` to catch missing trailing dots, CNAME-at-apex errors, and out-of-range SOA timers before `rndc reload`.
- Use `YYYYMMDDnn` SOA serials (or `serial-update-method unixtime` with inline signing) so secondaries never miss updates.
