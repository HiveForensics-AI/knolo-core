# OpenFGA Check Caching, Datastore Indexing & ListObjects Bounds

## Operational Rules
- Enable OpenFGA query caching (`--check-query-cache-enabled`) and iterator caching with bounded TTLs to absorb repeated hot-path `Check` calls from API gateways.
- Back production OpenFGA clusters with PostgreSQL or MySQL rather than in-memory storage, and monitor datastore connection pool saturation (`--datastore-max-open-conns`) and query latency.
- Enforce strict `--resolve-node-limit` and `--list-objects-deadline` ceilings so a pathological graph query cannot tie up worker goroutines.
- Prefer `BatchCheck` over sequential single `Check` calls when authorizing lists of 10–50 items in a single API response.

## Verification Checklist
- Benchmark p99 `Check` and `BatchCheck` latency under realistic tenant fan-out before production cutover.
- Confirm PostgreSQL query plans for tuple lookups use composite indexes without sequential scans.\n