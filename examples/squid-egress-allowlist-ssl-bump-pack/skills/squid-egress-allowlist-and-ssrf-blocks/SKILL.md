---
name: squid-egress-allowlist-and-ssrf-blocks
description: Lock down outbound corporate/VPC traffic in Squid with default-deny dstdomain allowlists and strict blocks on RFC1918 and cloud metadata IPs.
---
# Squid Default-Deny Egress & SSRF Protection

## ACL Ordering Invariants
- Place `http_access deny to_localhost`, `http_access deny to_linklocal` (`169.254.0.0/16` including AWS IMDS `169.254.169.254`), and `http_access deny to_private_nets` (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) **before** any `allow` rule in `squid`.
- Restrict `CONNECT` exclusively to `SSL_ports` (`443`) and allow only explicit `dstdomain` entries in version-controlled allowlist files, ending `squid.conf` with `http_access deny all`.
- Validate config syntax (`squid -k parse`) in CI before reloading live egress proxies (`squid -k reconfigure`).
