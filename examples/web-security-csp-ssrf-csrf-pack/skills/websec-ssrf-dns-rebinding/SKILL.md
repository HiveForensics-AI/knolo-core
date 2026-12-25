---
name: websec-ssrf-dns-rebinding
description: Stopping SSRF and DNS-rebinding attacks by validating resolved IPs at socket-connect time and blocking link-local/metadata ranges.
---

# SSRF SsrfDnsRebindingGuard, IP-Pinning & Cloud Metadata Blocking

## Defense Against SSRF & DNS Rebinding
- Apply SsrfDnsRebindingGuard on every outbound fetch/webhook driven by user URLs: resolve DNS once, reject loopback (`127.0.0.0/8`, `::1`), RFC1918 private networks, IPv4-mapped IPv6 (`::ffff:127.0.0.1`), and cloud metadata (`169.254.169.254`), and connect directly to the validated IP (re-validating every HTTP redirect hop).
- Enforce IMDSv2 (`HttpTokens=required`, hop limit 1) on cloud instances and route outbound webhook traffic through a dedicated isolated egress proxy.
