# RPKI-RTR Cache Resilience and Operational Failure Modes

Relying Party (RP) validators fetch TALs/RRDP/rsync repositories and stream Validated ROA Payloads (VRPs) to edge routers over the RPKI-to-Router (RTR, RFC 8210) protocol.

## Redundancy and diversity

- Run at least two independent RP validator instances per region — ideally using two distinct implementations (for example `rpki-client` and `Routinator`) — so a parser bug or RRDP stall in one validator never blinds edge routers.
- Connect every border router to multiple RTR caches over authenticated transport (SSH, TLS, or TCP-AO on an isolated management VRF), never over the unauthenticated public Internet.

## Fail-open cache expiry vs sudden VRP drops

- Understand RTR timers: when all RTR sessions drop, routers retain cached VRPs until the `Expire` timer elapses (commonly 2 hours), after which routes evaluate as `NotFound` (fail-open) rather than dropping all traffic.
- Monitor VRP count deltas and RRDP repository fetch errors continuously; alert if total VRPs drop by more than 10% in a single cycle (a symptom of a broken TAL or publication point outage) and configure SLURM local exceptions strictly with expiration reviews.
