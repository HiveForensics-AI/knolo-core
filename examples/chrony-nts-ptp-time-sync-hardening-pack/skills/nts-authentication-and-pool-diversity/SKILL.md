---
name: nts-authentication-and-pool-diversity
description: Prevent MITM clock-spoofing attacks against TLS, Kerberos, and distributed consensus nodes.
---
# NTS Cryptographic Time Auth & Multi-Source Quorum

## Operational Guidance
- Configure at least 4 independent NTS-capable NTP servers with iburst nts and ntsdumpdir /var/lib/chrony so Chrony cryptographically authenticates time packets.
- Keep bindcmdaddress strictly on 127.0.0.1 and ::1 (or Unix socket) and restrict allow directives exclusively to internal LAN/VPC client subnets.
