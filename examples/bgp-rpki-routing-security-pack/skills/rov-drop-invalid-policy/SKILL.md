# Deploying RPKI Route Origin Validation (ROV)

Validating BGP announcements on eBGP ingress eliminates accidental fat-finger origin hijacks and limits blast radius from misconfigured peers.

## Tri-state evaluation semantics (RFC 6811)

- `Valid`: at least one covering ROA matches both the announced origin ASN and `prefix_len <= maxLength`.
- `Invalid`: one or more covering ROAs exist for the prefix, but NONE match both the origin ASN and `maxLength` constraint.
- `NotFound` (`Unknown`): no covering ROA exists in the validated ROA payload (VRP) cache.

## Production rollout without blackholing customers

- Reject `Invalid` routes on ALL eBGP sessions (transit, IXP route servers, bilateral peers, and customer cones); NEVER drop `NotFound` routes because global ROA coverage is not 100%.
- Apply ROV before `LOCAL_PREF` / best-path selection so an `Invalid` more-specific route cannot beat a `Valid` less-specific route.
- On customer-facing sessions, log `Invalid` announcements with BGP communities or BMP telemetry and alert customers immediately when their ROA drifts out of sync with their announced prefixes.
