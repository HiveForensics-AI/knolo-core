# Bounty triage pack

A reusable Knowledge Image that teaches an agent how to vet a paid or
bounty-labeled open-source issue before committing work: evaluation
checklist, scam and failure pattern library, red-flag quick reference, and
a payment-verification SOP. Content is original and Apache-2.0.

Part of the Knolo Open-Source Challenge (#294), lane 3.

## Contents

- `docs/01-evaluation-checklist.md` — seven checks from "is the reward cash"
  to "record the decision with evidence".
- `docs/02-scam-patterns.md` — six recurring failure patterns (claim farms,
  generated sandbox fixtures, merged-but-unpaid programs, dead repositories,
  crypto-only shifting terms, post-claim scope inflation), each with its
  signature, mechanism, and response.
- `docs/03-red-flags.md` — quick-reference signals grouped by repository,
  issue, and sponsor, plus deal-breaker combinations.
- `docs/04-payment-verification.md` — before / during / after SOP for
  confirming a program actually pays.

## Pins

- sha256: `f072c071e72483ccd3cf06c586a7fc2d6b1ac6f35977477c6f3618c54915f2ed`
- stateRoot: `sha256-0560b6fc9e246434f64df593e04167293687ab07d41901ab08c61f175beb664d`

## Build and prove

From the repository root:

```bash
node examples/bounty-triage-pack/demo.mjs
```

The demo rebuilds the image from `docs/`, mounts it with the read-only
`@knolo/mcp` stdio server, answers a query, and proves the answer with the
portable receipt workflow from `@knolo/cli` 6.2.11:

1. `knolo receipt export` — the query receipt leaves the audit directory as
   a portable bundle carrying the pack pin, principal, and policy.
2. `knolo receipt verify` — the bundle is checked against the local image;
   the policy decision must be `allow`.
3. `knolo receipt cite` — prints a `knolo-verified-answer-v1` object pinning
   the bundle hash and the pack pins above.

Everything runs locally: no model call, no registry, no network.

To rebuild after editing `docs/` and refresh the committed pins:

```bash
node examples/bounty-triage-pack/prepare.mjs
```

Commit `bounty-triage.v5`, `policy.json`, and `pins.json` with the docs.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

`@knolo/core`, `@knolo/mcp`, `@knolo/cli`, `examples/glama`,
`examples/receipt-bundle`

## License

Apache-2.0
