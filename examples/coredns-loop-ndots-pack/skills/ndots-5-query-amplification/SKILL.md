# The Kubernetes `ndots:5` Query Amplification Trap

Kubernetes injects `options ndots:5` plus 3–4 cluster search domains (`<ns>.svc.cluster.local`, `svc.cluster.local`, `cluster.local`, node search domain) into every pod's `/etc/resolv.conf`.

## Why external API calls fire 8–10 DNS packets per lookup

- Because `api.stripe.com` has only 2 dots (`< 5`), glibc/musl tries EVERY search suffix first (`api.stripe.com.<ns>.svc.cluster.local`, `api.stripe.com.svc.cluster.local`, `api.stripe.com.cluster.local`) for BOTH `A` AND `AAAA` records — generating 6–8 guaranteed `NXDOMAIN` round trips BEFORE ever querying the real FQDN!
- Mitigations:
  1. Append a trailing dot (`api.stripe.com.`) on external hostnames where client TLS SNI / HTTP `Host` header handling strips trailing dots cleanly (verify library behavior first — some TLS verifiers reject trailing dots!).
  2. Better: set `dnsConfig: { options: [{ name: ndots, value: "2" }] }` in Pod specs for services calling external SaaS/cloud APIs (intra-cluster `svc.ns` still expands cleanly when using 2 dots or full `.svc.cluster.local`!).
  3. Avoid `dnsPolicy: ClusterFirst` search-path pollution from noisy host `/etc/resolv.conf` search lists on nodes.
