---
name: outbound-ssrf-and-dns-rebinding
description: Block SSRF, internal IP literals, IPv4-mapped IPv6, redirects, and DNS rebinding in outbound webhook dispatchers.
---

# Outbound Webhook SSRF and DNS Rebinding Defense

## Hazard

Systems that let tenants register custom webhook URLs become SSRF pivots into
cloud metadata services (`169.254.169.254`), loopback admin ports, or internal
VPC services unless outbound connections validate the resolved IP address at
connect time. Validating the URL hostname once before calling `fetch()` is
still vulnerable to DNS rebinding (a zero-TTL record resolving first to a public
IP and second to `127.0.0.1`) and HTTP `302` redirects to internal hosts.

## Rules

1. Allow only `https:` (never `http:`, `file:`, `gopher:`, or embedded
   `username:password@` credentials) and strip/reject non-standard ports unless
   explicitly permitted.
2. Deny every non-global IP range in both IPv4 and IPv6:
   - IPv4: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (CGNAT), `127.0.0.0/8`,
     `169.254.0.0/16` (link-local / cloud metadata), `172.16.0.0/12`,
     `192.168.0.0/16`, `224.0.0.0/4` (multicast), `240.0.0.0/4` (reserved).
   - IPv6: `::/128`, `::1/128`, `fc00::/7` (ULA), `fe80::/10` (link-local),
     `ff00::/8` (multicast), and IPv4-mapped addresses (`::ffff:0:0/96`, e.g.
     `::ffff:127.0.0.1` or `::ffff:7f00:1`) by unwrapping and testing the
     embedded IPv4 address.
3. Reject bracketed IPv6 literals, octal/hex/decimal integer IPv4 forms (such
   as `0x7f000001` or `2130706433`), and single-label internal hostnames.
4. Pin the validated IP address inside a custom `lookup` callback passed to
   `http`/`https`/`undici` so the TCP socket connects to the exact IP that
   passed validation, eliminating DNS rebinding TOCTOU races.
5. Disable automatic redirects (`redirect: 'manual'`) or re-run the full URL
   and resolved-IP policy on every `Location` hop with a strict hop limit.

## Checklist

- [ ] Scheme restricted to `https:` with no URL userinfo (`user:pass@`).
- [ ] All private, loopback, link-local, CGNAT, ULA, and IPv4-mapped IPv6 ranges denied.
- [ ] Resolved IP is pinned at socket connect time (custom DNS `lookup`), preventing DNS rebinding.
- [ ] Automatic HTTP 3xx redirect following is disabled or re-validated per hop.
