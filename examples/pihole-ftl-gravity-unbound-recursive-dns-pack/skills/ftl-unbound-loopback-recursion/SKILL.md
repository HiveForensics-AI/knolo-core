---
name: ftl-unbound-loopback-recursion
description: Pair Pi-hole FTL with a loopback Unbound instance for full DNSSEC validation without third-party resolver logging.
---
# Pi-hole FTL & Local Unbound Recursive Upstream

## Operational Guidance
- Point Pi-hole exclusively to 127.0.0.1#5335 and disable Pi-hole redundant DNSSEC validation when Unbound already validates DNSSEC with root hints.
- Disable EDNS0 client-subnet forwarding and verify dig @127.0.0.1 -p 5335 sigfail.verteiltesysteme.net returns SERVFAIL after every upgrade.
