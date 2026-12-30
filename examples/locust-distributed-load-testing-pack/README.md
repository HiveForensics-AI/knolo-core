# Locust Distributed Python Load Testing, FastHttpUser Tuning & SLO Gate Verification Knowledge Pack

Original Apache-2.0 engineering runbook covering Locust master/worker scaling, FastHttpUser gevent tuning, realistic wait-time pacing, and headless CI latency gates.

## Included Skills
- fasthttpuser-and-worker-cpu-headroom - FastHttpUser Selection & Unbiased Worker Sizing
- realistic-arrival-rates-and-data-feeds - Constant-Throughput Pacing & Cache-Realistic Test Data
- headless-ci-slo-gates-and-csv-artifacts - Headless CI SLO Assertions & Reproducible CSV Reports

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: 69803ef4b64e789fc68b21393f3e968c950caf62dede1d3dcb74a7a152f77a63)
- Verified stateRoot: sha256-536a06e13194745aff5f4b50ba02c0cc88ff544dd6ec4029f4bf0290ea843974
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/locust-distributed-load-testing-pack/build.mjs
node examples/locust-distributed-load-testing-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
