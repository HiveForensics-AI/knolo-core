# Honeycomb Wide Canonical Events, Refinery Tail Sampling & BubbleUp SLO Burn Knowledge Pack

High-cardinality observability engineering for Honeycomb structured wide events, Refinery rules/dynamic tail sampling, SLO burn alerts, and BubbleUp triage.

## Included Skills
- `honeycomb-wide-events-and-high-cardinality` - Canonical Wide Events Per Request, Rich Business Context & Embracing High Cardinality
- `honeycomb-refinery-tail-sampling-and-sample-rate` - Refinery Tail Sampling (100% Errors/Slow), EMA Dynamic Sampling & Preserving SampleRate
- `honeycomb-slos-burn-alerts-and-markers` - SLI Derived Columns, Multi-Window Burn Alerts & CI Deploy Markers

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 113efd2f793b934937e08030b660727878a1db82dcc991046912a0e9f58a7f64`)
- Verified `stateRoot`: `sha256-45a24c68f5ff0b4f69f44b6acc0ae6213bee97721cd327758d6b9ff646117103`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/honeycomb-wide-events-bubbleup-pack/build.mjs
node examples/honeycomb-wide-events-bubbleup-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
