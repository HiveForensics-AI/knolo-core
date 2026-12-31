---
name: peek-and-splice-sni-filtering-without-mitm
description: Use Squid ssl_bump peek/splice SNI inspection when egress domain control is needed without breaking cert pinning.
---
# Non-Intrusive SNI Peek-and-Splice vs Full TLS Interception

## Operational Guidance
- Prefer ssl_bump peek + splice/terminate based on TLS SNI hostnames over full MITM bump whenever possible, preserving end-to-end TLS and avoiding certificate-pinning failures in Go/Rust/Python runtimes.
- Validate squid.conf syntax cleanly with squid -k parse before running squid -k reconfigure so zero active proxied connections are dropped during allowlist updates.
