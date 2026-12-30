# Artillery Multi-Phase API & Playwright Hybrid Load Testing, SLO Thresholds & Distributed Runs Knowledge Pack

Original Apache-2.0 engineering runbook covering Artillery arrival-rate phases, realistic CSV payload feeds, ensure SLO gates, and Playwright browser synthetic probes.

## Included Skills
- `arrival-rate-phases-and-payload-feeds` - Multi-Phase Arrival Rates & Parameterized Payload Feeds
- `ensure-thresholds-and-ci-gates` - Automated CI Regression Gates via Artillery Ensure Thresholds
- `playwright-hybrid-and-distributed-runners` - Hybrid API + Playwright Flows & Distributed Load Generation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8840140e192ba994ea7e62d14311b5be2c5e66b6fd3471b946e1e85bf5b56bad`)
- Verified `stateRoot`: `sha256-d3184fb177ab2b3e8b8ba5a258ea1b8f4ffe0f7a6de64777c8f2385e5576b086`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/artillery-multiphase-load-playwright-pack/build.mjs
node examples/artillery-multiphase-load-playwright-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
