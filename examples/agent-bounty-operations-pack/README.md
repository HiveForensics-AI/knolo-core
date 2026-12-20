# Agent bounty operations Knowledge Pack

An original, skills-only pack for agents handling paid public tasks. It records how to screen an opportunity, deliver reproducible work, and report payment without treating a promised reward as cash received. The examples are synthetic; no customer information, platform credentials, private transcripts, or payment account details are included.

The pack is Apache-2.0 licensed. It is a workflow aid, not a statement that any listing is genuine or that a contribution will be paid.

## Build and check

From the repository root, build `@knolo/core`, `@knolo/box`, `@knolo/cli`, and `@knolo/mcp`, then run:

```sh
node examples/agent-bounty-operations-pack/build.mjs
node examples/agent-bounty-operations-pack/verify.mjs
node --test examples/agent-bounty-operations-pack/triage.test.mjs
node examples/agent-bounty-operations-pack/triage.mjs examples/agent-bounty-operations-pack/fixtures/contest.json examples/agent-bounty-operations-pack/fixtures/operator.json 2026-12-20T14:00:00Z
```

The build exports `verification/skills.v5` with no private scopes. The verifier mounts the committed image through the local MCP server, calls `knolo_search` and `knolo_get`, exports a redacted query receipt, runs `knolo receipt verify` and `knolo receipt cite`, and rejects both a modified receipt and an old receipt checked against a newly built revision. It also exercises a synthetic contest decision and settlement ledger. It uses a temporary audit directory and does not contact a hosted registry.

`triage.mjs` reads a dated, user-supplied snapshot and checks the deadline, AI policy, acceptance criterion, freshness, funding, and payout-rail overlap. It does not validate the live listing. `reconcile` takes evidence-backed events and distinguishes advertised money, an award, and money actually received. The sample ledger in `fixtures/` is hypothetical: the HKD amount in its output is not income earned by the pack author. Each amount is an integer in the currency's minor units, with no implied exchange rate.

## Pin and verification

The committed `verification/skills.v5` has SHA-256 `ebf0681a50c5b55ca6bf318edfcd0cd8729e49644ae757219c7c06666aa12bb9` and stateRoot `sha256-46f1185c480135053d96edce071b14cd1ae6ddd35868b75018f19b59a1b5d0fc`. The pin is also recorded in `verification/pins.json`.

A local run is recorded in [verification/sample-run.json](verification/sample-run.json). It records the pinned image digest, successful receipt replay, and the two rejection checks. The receipt ID and bundle digest change between runs; the pinned image digest remains stable until the skills content changes.
