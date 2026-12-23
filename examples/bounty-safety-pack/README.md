# Bounty Safety Notes — example Knowledge Pack

An original, redistributable Knolo Knowledge Pack for AI agents and developers
who evaluate paid open-source tasks. It covers four practical stages:

1. **Paid bounty triage** — distinguish a real funded offer from a proposal,
   assess payment evidence and economics, and protect secrets.
2. **Untrusted repository safety** — isolate the workspace, inspect scripts
   before running them, and keep a submitted patch reviewable.
3. **Scope and evidence** — reproduce the baseline, follow the allowed-file
   scope, test boundary cases, and report only what was verified.
4. **Claim and payment discipline** — match the submission rules, provide only
   the payout details the terms require, and record the true outcome.

The notes are general operational heuristics, not legal or financial advice,
and they do not promise that any bounty will pay. They contain no private task
material, credentials, or third-party text. Contribution license:
**Apache-2.0** (the repository license).

## What is in this directory

| Path | Purpose |
|---|---|
| `skills/*/SKILL.md` | Source knowledge for the four skills |
| `run.mjs` | Offline build → mount → MCP query → receipt export/verify/cite smoke |
| `artifacts/skills.v5` | Shareable V5 Knowledge Image built from `skills/` |
| `artifacts/policy.json` | Image policy: default deny, read/query for `box:reader` |
| `artifacts/pins.json` | Image `sha256`, `stateRoot`, build time, source digest |
| `artifacts/receipt-bundle.json` | Portable query receipt from the demonstration query |
| `artifacts/verified-answer.json` | Output of `knolo receipt cite` for that bundle |

The pack includes only the `skills` scope. Memory and transcripts are not
built, exported, or published.

## Pins for the committed image

```text
byte sha256:  f6c227be5a9f46d3d6e970e1b5ba5eb5ffedc842e6fe7052efc88a07e51e7c9a
stateRoot:    sha256-4a5e93e771dc29bb14b041fba28b1894b9d7ff4c4849f24d9c95d18e66b722b0
commitDigest: sha256-85669f60f043e363e3c3965bff5a0a39b957a779bf4da5f336f477a046d2fe2d
builtAt:      2026-12-23T08:06:29.164Z
```

`knolo verify artifacts/skills.v5` reports `"verified": true` and the same
`stateRoot`.

## Run the offline smoke

Build the workspace packages used by the example (`core`, `exchange`, `cli`,
`box`, `tools`, and `mcp`), then from the repository root:

```bash
node examples/bounty-safety-pack/run.mjs
```

The script uses a temporary publisher home and receiver home. It does not
contact Hub, call a model, open a port, or leave files in the repository. It:

1. initializes `knolo-box` with `skills/` and an empty managed-skills folder;
2. builds the image, checks `status` (`pinMatches: true`, `stale: false`) and
   runs `knolo verify`;
3. exports the shareable scope with `--license Apache-2.0` and checks that the
   copied bytes and pins are unchanged;
4. copies the image and policy to a receiver, verifies the copy, and mounts it
   with `knolo mount add` for principal `box:reader`;
5. starts `knolo-mcp` over stdio and calls `knolo_search` for
   **"untrusted repository inspect scripts before running"**;
6. exports the resulting `openclaw-knolo-query-v1` audit record as a
   `knolo-receipt-bundle-v1`, verifies it with `knolo receipt verify`, and
   produces `knolo-verified-answer-v1` with `knolo receipt cite`.

Pass `--artifacts <dir>` to copy the built image, policy, pins, bundle, and
verified-answer object to a directory for inspection.

## Observed verification output

From the single run that produced the committed artifacts (a fresh run
produces the same image pins but a new receipt id):

```json
{
  "ok": true,
  "skills": "skills",
  "builtAt": "2026-12-23T08:06:29.164Z",
  "sha256": "f6c227be5a9f46d3d6e970e1b5ba5eb5ffedc842e6fe7052efc88a07e51e7c9a",
  "stateRoot": "sha256-4a5e93e771dc29bb14b041fba28b1894b9d7ff4c4849f24d9c95d18e66b722b0",
  "query": "untrusted repository inspect scripts before running",
  "receiptId": "qr_10b43e4887f3470b9d8270ee",
  "receiptVersion": "knolo-receipt-bundle-v1",
  "verified": true,
  "verifiedAnswerVersion": "knolo-verified-answer-v1"
}
```

`knolo receipt verify` reported `integrity: "record-and-replay"` and
`decision: "allow"`. The top search hit was
`skills/untrusted-repo-safety/SKILL.md`, lines 15–25. The resulting
verified-answer object is:

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-34868f2a0d0d8145c1676c7ae77b39391b3f81e8f5aa51c1295c44f4f58685d2",
  "pack": {
    "byteSha256": "f6c227be5a9f46d3d6e970e1b5ba5eb5ffedc842e6fe7052efc88a07e51e7c9a",
    "stateRoot": "sha256-4a5e93e771dc29bb14b041fba28b1894b9d7ff4c4849f24d9c95d18e66b722b0"
  }
}
```

As with every Knolo receipt, this is an integrity check: it shows the cited
bundle and pack pin were checked locally. It does not prove the advice is
correct for a particular bounty, and it does not cover any sentence outside
the verified-answer object.

## Using the image directly

```bash
knolo verify artifacts/skills.v5
knolo mount add sha256:f6c227be5a9f46d3d6e970e1b5ba5eb5ffedc842e6fe7052efc88a07e51e7c9a \
  --path artifacts/skills.v5 --policy artifacts/policy.json \
  --config /tmp/bounty-safety-mcp.json --id bounty-safety --agent my-agent \
  --audit-dir /tmp/bounty-safety-audit
```

Then start `knolo-mcp --config /tmp/bounty-safety-mcp.json` and search for
terms such as `paid bounty evidence`, `untrusted repository install scripts`,
or `claim payment secrets`. The image was built locally with `knolo-box`; it
has not been uploaded to the public Hub.
