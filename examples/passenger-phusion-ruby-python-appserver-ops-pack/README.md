# Phusion Passenger Production App Server, Pool Sizing, Zero-Downtime Restarts & Memory Caps Pack

Original Apache-2.0 engineering runbook covering Passenger Nginx integration, smart-spawning CoW memory savings, passenger-status diagnostics, and rolling restarts.

## Included Skills
- `pool-sizing-and-cow-smart-spawning` - MaxPoolSize Sizing, MinInstances & Smart Spawning
- `rolling-restarts-and-max-requests-hygiene` - Zero-Downtime Rolling Restarts & Memory Limit Recycling
- `passenger-status-and-log-isolation` - passenger-status Live Inspection & Process Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 28d74ac448e93fd73038f6c0f2d7aba9f70ce4a8a2010da1e2ddece44ead09d6`)
- Verified `stateRoot`: `sha256-b40405c06b29fb50844eee59075b3fac2613a9af5feb789db40547f4e73014fe`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/passenger-phusion-ruby-python-appserver-ops-pack/build.mjs
node examples/passenger-phusion-ruby-python-appserver-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
