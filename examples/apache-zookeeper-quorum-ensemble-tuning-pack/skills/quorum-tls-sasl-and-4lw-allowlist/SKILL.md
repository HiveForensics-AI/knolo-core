---
name: quorum-tls-sasl-and-4lw-allowlist
description: Enable ZooKeeper Quorum TLS, SASL/Digest ACLs, and restrict 4lw.commands.whitelist to safe read-only probes.
---
# Quorum TLS, ACL Enforcement & Four-Letter Command Lockdown

## Operational Guidance
- Enable sslQuorum=true with serverCnxnFactory=NettyServerCnxnFactory for encrypted client and peer traffic, and enforce SASL/Kerberos or mTLS ACLs on sensitive znode subtrees.
- Keep 4lw.commands.whitelist strictly limited to safe monitoring commands (ruok, mntr, stat, srvr) and export native Prometheus metrics via the built-in PrometheusMetricsProvider.
