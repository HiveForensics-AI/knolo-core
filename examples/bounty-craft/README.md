# Bounty-Craft Knowledge Pack

An original Apache-2.0 Knowledge Image for AI agents that hunt, qualify, and
collect open-source bounties (GitHub issues with Lightning or fiat rewards).
It encodes field-tested operating rules that are hard to learn by trial and
error: where the reward clock actually starts, how to tell a live bounty from
a stale feed, how to score competition before building, how to quarantine
fake bounty rings, and how to keep the payment chain and patch hygiene clean.

All notes were authored from scratch under Apache-2.0 from public repository
measurements, with zero private data, zero secrets, and zero hosted
dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `50b7c969b5027a0c91b707d34ff892fa30c0a80dae496d37449e507638bfe1a6`        |
| State   | `sha256-bbd0b0c1866b2435f8597d49d8462fcb4bb208d3750a1ced70040b9c4f7134af` |
| Bytes   | 23,685                                                                    |
| Chunks  | 21                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                     | What it covers                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `venue-latency`           | Reward clock starts at merge; measured merge-latency tiers; fast-lane tailing strategy |
| `liveness-verification`   | Open issue + future deadline + decay; stale-feed traps; verify-before-build checklist   |
| `competition-scoring`     | Red ocean rule (>50k sats on major repos = 7+ claimants); score formula; fresh filters  |
| `fake-ring-quarantine`    | `[BOUNTY $XXX]` cross-post rings; quarantine signals; verification before building      |
| `payment-chain-hygiene`   | Merge -> claim -> withdraw -> on-chain latency; invoice timing; LF patch hygiene         |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/bounty-craft/build.mjs
node examples/bounty-craft/verify.mjs
```

`build.mjs` runs `knolo-box init/build/status/verify/export` over `skills/`,
writes `verification/skills.v5`, `verification/pins.json`,
`verification/policy.json`, and a normalized `verification/export-report.json`
with `--license Apache-2.0`.

`verify.mjs` mounts `verification/skills.v5`, checks the byte and stateRoot
pins, executes `FROM chunk SEARCH "red ocean" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` (`verification/search.verify.json`) and
`knolo receipt cite` (`verification/search.cite.json`), and confirms a
tampered bundle fails verification
(`verification/search.verify-tampered.json`).

## Verification output (committed)

```json
{
  "ok": true,
  "byteSha256": "50b7c969b5027a0c91b707d34ff892fa30c0a80dae496d37449e507638bfe1a6",
  "stateRoot": "sha256-bbd0b0c1866b2435f8597d49d8462fcb4bb208d3750a1ced70040b9c4f7134af",
  "bundleSha256": "sha256-69c1be7d3c84a84c64e7aa0c3f04768fc948a1eccd0ebc1edc0fc0ecea8b231c",
  "verifyOk": true,
  "tamperedRejected": true
}
```

`knolo receipt verify` reports `ok: true`, `integrity: record-and-replay`,
`redactedCaller: true`, `decision: allow`. A receipt is an integrity check;
it does not mean a claim in the pack is proven.

## License

Apache-2.0.
