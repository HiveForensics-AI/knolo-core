---
name: outbound-ssrf-and-dns-rebinding
description: Defend outbound webhook delivery against SSRF, private IP access, redirect hops, and DNS rebinding.
---

# Outbound Webhook SSRF and DNS-Rebinding Defenses

## Core Rules

1. **Restrict URL schemes and ports.** Allow only `https://` destinations (and optionally `http://` in explicit local dev environments) on standard ports (`443`, or an explicit allowlist). Reject `file://`, `gopher://`, `ftp://`, and URLs containing embedded credentials (`user:pass@host`).
2. **Block all non-global IP ranges.** Reject loopback (`127.0.0.0/8`, `::1`), private RFC 1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local and cloud metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`), multicast, unspecified (`0.0.0.0/8`, `::`), and IPv4-mapped IPv6 addresses (`::ffff:127.0.0.1`, `::ffff:169.254.169.254`).
3. **Pin the resolved IP to prevent DNS rebinding.** Do not call `dns.lookup` to validate the IP and then let `fetch` perform a second DNS lookup — a malicious DNS server with a 0-second TTL can return a public IP on the first lookup and `169.254.169.254` on the second. Pass a custom `lookup` callback or pinned-IP agent so the TCP socket connects only to the already-validated IP address while preserving the original `Host` header and TLS SNI `servername`.
4. **Re-validate every redirect or disable redirects.** Outbound webhook senders should either set `redirect: 'manual'` and treat `3xx` as non-2xx failure, or validate every `Location` hop against the same scheme, port, and pinned-IP policy with a strict hop cap (for example, max 3 redirects).

## Verification Checklist

- Direct IP literals (`http://169.254.169.254/latest/meta-data/`, `http://[::ffff:127.0.0.1]/`) are rejected before any socket opens.
- A DNS lookup returning both a public IP and a private IP is rejected fail-closed.
- A `302` redirect from a public test host to `http://127.0.0.1` is blocked.
