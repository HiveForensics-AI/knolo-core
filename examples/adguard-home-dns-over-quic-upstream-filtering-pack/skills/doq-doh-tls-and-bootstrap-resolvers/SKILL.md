---
name: doq-doh-tls-and-bootstrap-resolvers
description: Configure encrypted upstream resolvers, explicit bootstrap DNS, and automated ACME certificate reloads in AdGuard Home.
---
# DoQ/DoH TLS Termination & Bootstrap Resolvers

## Operational Guidance
- Always define plain-IP bootstrap_dns servers (such as 1.1.1.1 or 9.9.9.9) alongside DoH/DoQ upstreams so AdGuard Home can resolve upstream hostnames after a cold reboot.
- Serve DoQ on UDP/853 and DoT on TCP/853 with allow_unencrypted_doh disabled unless terminated behind a trusted local reverse proxy.
