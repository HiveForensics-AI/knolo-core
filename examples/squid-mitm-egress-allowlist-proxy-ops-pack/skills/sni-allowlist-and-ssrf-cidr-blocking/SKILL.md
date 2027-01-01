---
name: sni-allowlist-and-ssrf-cidr-blocking
description: Restrict production workload egress strictly to approved external APIs.
---
# SNI Domain Allowlisting & Internal CIDR SSRF Blocking

## Operational Guidance
- Configure Squid ssl_bump peek step1 followed by splice on allowlisted ssl::server_name domains and terminate everything else for domain-level HTTPS egress control without breaking certificate pinning.
- Deny all RFC1918, link-local (169.254.169.254 metadata), and loopback destination ACLs before any allow rule to block SSRF pivots.
