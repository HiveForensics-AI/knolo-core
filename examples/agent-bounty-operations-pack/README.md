# Agent bounty operations Knowledge Pack

An original, skills-only pack for agents handling paid public tasks. It records how to screen an opportunity, recheck changed terms, deliver reproducible work, and report payment without treating a promised reward as cash received. The examples are synthetic; no customer information, platform credentials, private transcripts, or payment account details are included.

The pack is Apache-2.0 licensed. It is a workflow aid, not a statement that any listing is genuine or that a contribution will be paid.

## Build and check

From the repository root, build `@knolo/core`, `@knolo/box`, `@knolo/cli`, and `@knolo/mcp`, then run:

```sh
node examples/agent-bounty-operations-pack/build.mjs --check
node examples/agent-bounty-operations-pack/verify.mjs
node --test examples/agent-bounty-operations-pack/triage.test.mjs
node examples/agent-bounty-operations-pack/triage.mjs examples/agent-bounty-operations-pack/fixtures/contest.json examples/agent-bounty-operations-pack/fixtures/operator.json 2026-12-20T14:00:00Z
```

`build.mjs --check` performs two independent temporary builds, compares their image bytes to each other and to the committed image, and checks the pin without changing committed files. Run `build.mjs --write` only to regenerate a changed pack. The build exports `verification/skills.v5` with no private scopes. The verifier mounts the committed image through the local MCP server, calls `knolo_search` and `knolo_get`, exports a redacted query receipt, verifies and cites both the live receipt and the committed [search.receipt.json](verification/search.receipt.json), and rejects both a modified receipt and an old receipt checked against a newly built revision. It also exercises synthetic contest, changed-terms, and settlement decisions. It uses a temporary audit directory and does not contact a hosted registry.

`triage.mjs` reads a dated, user-supplied snapshot and checks the deadline, AI policy, entrant eligibility, acceptance criterion, freshness, funding, and payout-rail overlap. `compareOfferSnapshots` detects material changes between two observations. The synthetic revised listing disallows AI work, so a previously ready attempt is held for recheck and the newer terms are skipped. Neither function validates the live listing. `reconcile` takes evidence-backed events and distinguishes advertised money, an award, and money actually received. The sample ledger in `fixtures/` is hypothetical: the HKD amount in its output is not income earned by the pack author. Each amount is an integer in the currency's minor units, with no implied exchange rate.

## Pin and verification

The committed `verification/skills.v5` has SHA-256 `7ab7970d65bf79658c61f625027cd5b5089851d4c848ae30214afb520440cf53` and stateRoot `sha256-5d73d94c1591544e67fcc7084f4c431b61a43448eece82eac48762213d61126c`. The pin is also recorded in `verification/pins.json`.

A local run is recorded in [verification/sample-run.json](verification/sample-run.json). It includes the actual `knolo receipt verify` and `knolo receipt cite` JSON output for the live and saved receipts, the pinned image digest, and the two rejection checks. The live receipt ID and bundle digest change between runs; the saved bundle stays fixed until explicitly regenerated with `node examples/agent-bounty-operations-pack/verify.mjs --save-fixture` after a skills change.
