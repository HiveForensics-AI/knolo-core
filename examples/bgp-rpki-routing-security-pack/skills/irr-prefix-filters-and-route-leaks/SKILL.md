# Prefix Filtering, Max-Prefix Limits, and Route-Leak Prevention

RPKI ROV validates origin ASNs only — it does NOT stop route leaks where a transit customer re-announces a provider's valid routes to another provider.

## Mandatory eBGP ingress and egress guardrails

- Generate explicit strict prefix-lists (`bgpq4`) from customer IRR `AS-SET` objects and refresh them automatically on a bounded schedule; reject announcements longer than `/24` (IPv4) or `/48` (IPv6) on the global DFZ.
- Filter RFC 1918, RFC 6598 (CGNAT), documentation ranges (`192.0.2.0/24`, `2001:db8::/32`), bogon ASNs (`0`, `23456`, private `64512-65534`), and your own ASN on eBGP ingress.
- Configure `maximum-prefix` thresholds on every peer session (sized ~1.5x–2x current announced count with restart timers) so an upstream full-table leak into a peering session cannot exhaust router FIB memory.

## Route-leak prevention (RFC 9234 and ASPA)

- Enable BGP Roles and the `Only to Customer` (`OTC`, RFC 9234) attribute across provider, customer, and lateral peer sessions so routes received from a transit provider or peer are never leaked to another provider or peer.
- Publish Autonomous System Provider Authorization (ASPA) objects registering your authorized upstream transit providers to enable cryptographically verifiable upstream-path leak detection as routers adopt ASPA.
