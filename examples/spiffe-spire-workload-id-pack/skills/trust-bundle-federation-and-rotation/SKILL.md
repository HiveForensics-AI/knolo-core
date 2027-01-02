# Trust Bundle Federation and Zero-Downtime Rotation

SPIRE rotates leaf SVIDs automatically (commonly at 50% of a 1-hour TTL) and rotates intermediate/root CAs on multi-day/week cadences. Applications that read SVID files only once at startup break abruptly on rotation.

## Live SVID and bundle consumption

- Integrate workloads directly with the SPIFFE Workload API (`spiffe-go`, `py-spiffe`, Envoy SDS, or `spiffe-helper` with atomic symlink swap + reload signal) so new X.509-SVIDs and updated Trust Bundles take effect live without restarting connections.
- Never hardcode a static CA PEM file from a one-time export for a SPIRE-managed trust domain; always subscribe to bundle updates via Workload API so upcoming CA roots are trusted BEFORE signing cuts over (`ca_ttl` >= `2 * default_x509_svid_ttl`).

## Cross-domain federation

- Federate distinct trust domains (`prod-us.example` <-> `prod-eu.example`) using authenticated SPIFFE Bundle Endpoints (`https_spiffe` or `https_web` with pinned bootstrap bundle), never by sharing one monolithic root CA key across unrelated blast domains.
