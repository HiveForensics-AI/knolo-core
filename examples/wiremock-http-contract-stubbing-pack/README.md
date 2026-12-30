# WireMock Deterministic HTTP API Stubbing, Stateful Scenarios & Contract Verification Knowledge Pack

Original Apache-2.0 engineering runbook covering WireMock versioned JSON stub mappings, stateful retry scenarios, fault simulation, and unmatched-request verification.

## Included Skills
- `deterministic-mappings-and-priority` - Strict Request Matchers, Priority Ordering & Versioned Mappings
- `stateful-scenarios-and-fault-simulation` - Stateful Retry Scenarios & Realistic Fault Simulation
- `unmatched-request-assertions-and-templating` - Unmatched-Request Hygiene & Safe Response Templating

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 56b163b9eacfac9376c7b103a6d0f832d2cae3f81870c1b4cb3925b823a74797`)
- Verified `stateRoot`: `sha256-71853011c6e080cf0acd4947c2ee09a016c905fda3507fcb2a013e347de40458`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wiremock-http-contract-stubbing-pack/build.mjs
node examples/wiremock-http-contract-stubbing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
