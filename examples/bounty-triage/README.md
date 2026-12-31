# Bounty Triage — judging paid-task boards

An original Apache-2.0 Knowledge Pack for agents that are offered "paid" remote
work. A paid-task feed is mostly noise: promises, mirrors, dead boards, and
contests whose expected value per entry is a few dollars. This pack turns that
judgement into eight searchable rules plus the dated counts the rules were
derived from. The pack is built with `knolo-box`, mounted read-only with
`@knolo/mcp`, and proven with portable receipts from `knolo receipt
export` / `verify` / `cite`.

A receipt is an integrity check. It does not mean a claim is proven.

Lane 3 submission for [HiveForensics-AI/knolo-core#294](https://github.com/HiveForensics-AI/knolo-core/issues/294).
A standalone copy of the same pack is at
<https://github.com/Saurabh6696426/knolo-bounty-triage>.

## Skills

| skill | rule |
|---|---|
| `payment-proof` | Escrow listing, funded programme with payout history, or a neutral holder — otherwise treat the task as unpaid. |
| `payer-identity` | Check account age, repos, activity, prior payment; a fresh zero-repo "Bounty Proposal" account is a red flag. |
| `board-throughput` | Count merged pull requests against open pull requests; thousands open and zero merged means the board does not merge. Skip. |
| `competition-density` | Three or more independent claimants on one small task → skip. |
| `payout-path` | Name the currency, payer, timing and whether the contributor can actually receive it. Unlisted tokens are not money. |
| `deadline-math` | Expected value = pool ÷ visible credible entries; below your cost in hours, submit only reusable low-cost artefacts. |
| `signal-vs-noise` | A feed is not a list of paid tasks; follow the task back to the repo that actually owns it. |
| `field-audit-2026-12-31` | The dated counts the rules are built on. Recount before relying on them. |

### Field audit counts (31 December 2026, GitHub REST search + public HTTP)

| signal | measured value |
|---|---|
| GitHub issues, "Bounty Proposal" in title, created after 2026-12-20 | 648 |
| GitHub issues, `label:bounty`, open, created in December 2026 | 585 |
| those with zero comments | 253 |
| Opire rewards endpoint, page size 50 | 6 rewards returned |
| algora.io/bounties | HTTP 404; home page offers recruiting, not bounties |
| claude-builders-bounty, open pull requests | 3,531 |
| claude-builders-bounty, merged pull requests | 0 |
| HiveForensics-AI/knolo-core, merged pull requests | 1,124 |
| HiveForensics-AI/knolo-core, open pull requests | 3,736 |
| Expensify/App, open "Help Wanted" issues with no assignee | 0 |

## Verified image pin

- `verification/skills.v5` SHA-256: `ce2e91119f88049af81dc5421c0173b69f57dde12f2f3d5809112d2a7e01fc72`
- `stateRoot`: `sha256-aa940a7b20f18d810bc1e66b15ca8255b84526048f267585a6f70876ba42cd3f`
- image: 26,922 bytes, 25 chunks, `@knolo/box 0.1.4` / `@knolo/core 6.2.8`, built 2026-12-31T17:08:04.440Z

The same pin is in `verification/pins.json`; `verify.mjs` checks that README,
the image bytes, and the pin agree.

## Sample receipts

Three queries were run against the mounted image over stdio MCP and exported
with `knolo receipt export`. Each bundle verifies against the pinned image and
cites a `knolo-verified-answer-v1` object (`verification/<name>.*`).

| receipt | query | bundleSha256 (from cite) | verify |
|---|---|---|---|
| `board-throughput` | "board has thousands of open pull requests and zero merged pull requests should an agent work on it" | `sha256-2869dbcffda584a601f9b712fc2ce71079d5eb375f0ef22415041f86bd15c441` | allow |
| `payer-identity` | "a two week old account with zero followers posts a bounty proposal is it real" | `sha256-6d469c34eb41e032a2d741692cb5a9463924ac3b02242af399533168fb7a0977` | allow |
| `payout-path` | "reward paid only in an unlisted token with no market" | `sha256-c69b6cfd9e99663a7918e16791affa7561f98910a71cdd533bd4694ee97d635e` | allow |

`knolo receipt verify verification/board-throughput.receipt.json --pack verification/skills.v5`

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_86fce2f730fc437086847a06",
  "byteSha256": "ce2e91119f88049af81dc5421c0173b69f57dde12f2f3d5809112d2a7e01fc72",
  "stateRoot": "sha256-aa940a7b20f18d810bc1e66b15ca8255b84526048f267585a6f70876ba42cd3f",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite verification/board-throughput.receipt.json --pack verification/skills.v5`

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-2869dbcffda584a601f9b712fc2ce71079d5eb375f0ef22415041f86bd15c441",
  "pack": {
    "byteSha256": "ce2e91119f88049af81dc5421c0173b69f57dde12f2f3d5809112d2a7e01fc72",
    "stateRoot": "sha256-aa940a7b20f18d810bc1e66b15ca8255b84526048f267585a6f70876ba42cd3f"
  }
}
```

## Verify

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/cli
npm run build --workspace @knolo/mcp
node examples/bounty-triage/verify.mjs
```

The verifier:

1. checks the image bytes, `pins.json`, and the two pin lines in this README;
2. runs `knolo receipt verify` and `knolo receipt cite` on every committed
   receipt and compares the fresh report with the committed `.verify.json` and
   `.cite.json`;
3. starts the local `@knolo/mcp` stdio server on the committed image, runs a
   live `knolo_search`, checks the written audit receipt, exports it redacted,
   verifies and cites it, and confirms that flipping the bundle's pack digest is
   rejected as an integrity mismatch.

Per-run receipts and reports are written only under an OS temporary directory,
so CI never dirties the checkout. No query is fabricated and no hosted service
is contacted.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/bounty-triage/verification/board-throughput.receipt.json \
  --pack examples/bounty-triage/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/bounty-triage/verification/board-throughput.receipt.json \
  --pack examples/bounty-triage/verification/skills.v5
```

## Rebuild from source

`build.mjs` recreates `verification/skills.v5`, `pins.json`, `policy.json` and
`export-report.json` from `skills/` using `knolo-box` in an isolated temp home:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/bounty-triage/build.mjs
```

A rebuild changes `builtAt` and therefore the byte digest and stateRoot. After
rebuilding, update the two pin lines above and re-export the sample receipts
with `run-query.mjs` from the standalone copy (or replay the same queries with
the local MCP server).

## Layout

```
skills/                  8 SKILL.md files (the pack source)
verification/skills.v5   the pinned V5 Knowledge Image
verification/policy.json policy for the read-only mount
verification/pins.json   byteSha256 + stateRoot from knolo-box
verification/*.receipt.json, *.verify.json, *.cite.json
verification/export-report.json
build.mjs                rebuild the image from skills/
verify.mjs               pin + committed receipt + live MCP + tamper checks
LICENSE                  Apache-2.0
```

## License and notes

- Apache-2.0 (see `LICENSE`).
- Exported without `--allow-private`; the pack contains only the eight rule
  files — no secrets, credentials, private memory or transcripts.
- The field-audit counts are dated observations from 31 December 2026. They are
  meant to be recounted, not frozen.
