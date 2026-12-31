---
name: zero-trust-egress-allowlists-and-connect-ports
description: Enforce explicit dstdomain allowlists and restrict CONNECT solely to SSL_ports (443) to prevent open-relay abuse.
---
# Zero-Trust Egress Domain Allowlists & Safe CONNECT Rules

## Operational Guidance
- Keep http_access deny !Safe_ports and http_access deny CONNECT !SSL_ports at the very top of squid.conf, followed by explicit source-subnet + dstdomain allowlists and a final http_access deny all.
- Deny RFC1918, loopback, and cloud metadata IPs (169.254.169.254) via dst ACLs so internal services cannot abuse the egress proxy as an SSRF pivot.
