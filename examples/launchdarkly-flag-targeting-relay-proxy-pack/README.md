# LaunchDarkly Relay Proxy, Context Targeting & Flag Lifecycle Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering LaunchDarkly Relay Proxy HA caching, deterministic Context bucketing, fallback defaults, and stale-flag retirement governance.

## Included Skills
- `relay-proxy-and-sdk-resilience` - LaunchDarkly Relay Proxy HA, Redis Store & Offline Fallbacks
- `multi-context-targeting-and-pii` - Multi-Kind Context Bucketing, Private Attributes & Client-Side Exposure
- `flag-lifecycle-and-kill-switches` - Permanent Kill-Switches vs Temporary Release Flags & Code Reference Cleanup

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 60acc6f5fbdd0a425db97790d1017367ca716beeaa882ae08db2592964cd863a`)
- Verified `stateRoot`: `sha256-f38e6097b0c48d40f9b09c9a070dd5211cc0d86c2914b23cae077f71dc0955d3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/launchdarkly-flag-targeting-relay-proxy-pack/build.mjs
node examples/launchdarkly-flag-targeting-relay-proxy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
