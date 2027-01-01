---
name: dtls-udp-acceleration-and-tls-priorities
description: Maximize throughput with DTLS while enforcing strict TLS 1.2+/1.3 cipher priorities on TCP/443.
---
# DTLS 1.2 UDP Tunneling & GnuTLS Cipher Hardening

## Operational Guidance
- Keep both tcp-port and udp-port on 443 with try-mtu-discovery = true so OpenConnect clients automatically upgrade from TLS to low-latency DTLS without TCP-over-TCP meltdown.
- Set tls-priorities to NORMAL:%SERVER_PRECEDENCE:%COMPAT:-VERS-SSL3.0:-VERS-TLS1.0:-VERS-TLS1.1 and reload certificates cleanly via occtl reload.
