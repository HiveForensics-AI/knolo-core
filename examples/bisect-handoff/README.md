# Hand off a regression search between CI agents

A two-page print preview lost one line. The first worker has the Git graph,
two recorded test results and a price list in build minutes. The second
worker has a fixed CI budget. Which revision should it run next, and what
evidence did it use?

```mermaid
flowchart LR
  base --> layout --> wrap --> merge
  base --> font --> shape --> merge
  merge --> cache --> export --> print --> tip
```

## Run locally

From the repository root after `npm ci` and `npm run build` (Node 24.16+):

```sh
cd examples/bisect-handoff
node --test test.mjs
node pack.mjs handoff
node replay.mjs handoff/full.json
node replay.mjs handoff/short.json
node replay.mjs handoff/full.json export=pass
node replay.mjs handoff/full.json layout=pass shape=pass merge=fail
```

Use a fresh output directory. The sender runs `knolo-box build` on just
[three fictional inputs](packet), searches for `print regression` over
in-process MCP with limits 3 and 2, and runs `knolo receipt export --redact`
for each query. No memory, skills or transcripts are included. See the
[pack sharing guide](../../docs/guides/pack-share-mount.md) for mount options.

The receiver needs the example code, built workspaces, `files.v5` and **one**
JSON bundle. It checks the pin below, runs `receipt verify` and `receipt cite`,
then uses `knolo_get` only on the returned spans. It never reads `packet/`.
Extra observations are printed under `local` and are outside the citation.

| Receipt and observations                  | Decision                                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Full                                      | Nine candidates. Test `export` first. Budget 25 minutes in the worst case.                         |
| Short                                     | Verification succeeds on the same image, but the sender never retrieved `runs`. No recommendation. |
| Full, `export=pass`                       | Run `print` to separate `print` from `tip`.                                                        |
| Full, `layout=pass shape=pass merge=fail` | Only `wrap` and `merge` remain. Restore the missing toolchain to tell them apart.                  |

## Why spend 13 minutes on the first build?

Assume one regression, inherited by all descendants, deterministic tests and
fixed costs. Each run splits the candidates into ancestors of the chosen
revision (including itself, fail) and the rest (pass). [The planner](plan.mjs)
minimizes run cost plus the larger remaining budget across the two branches.
Ties keep history order. It stops when no runnable test can split the set.
A skipped revision can still be the culprit.

Starting with the six-minute `merge` costs up to 31 minutes. Starting with
`export` costs 13 plus at most 12. This is optimal. If `print` broke the
preview, only testing `export` can rule out `export`, and only testing
`print` can rule out `tip`. Together they cost 25. The tests simulate all
nine culprits by propagating failures forward through the graph.

For another small DAG, replace the JSON rows in the three inputs. List
parents before children with one root and one tip. Use positive whole minutes
or `null` for an unavailable build. Exact search is exponential and capped at
16 revisions. Rebuild, review the inputs and distribute the new pin
independently in `replay.mjs`. The tests and search terms target this fixture.

## Verify and cite

One full run with the workspace CLI. The pack pin is stable. Receipt IDs
and bundle hashes vary per export.

```sh
node ../../packages/cli/bin/knolo.mjs receipt verify handoff/full.json --pack handoff/files.v5
node ../../packages/cli/bin/knolo.mjs receipt cite handoff/full.json --pack handoff/files.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ec443adaace048aa86022a32",
  "byteSha256": "3c9b3e6881ff59c6f9293d7225044010b70351d65a8584a4278a4306f5b3f03f",
  "stateRoot": "sha256-a03bb7f22523b62ce5aec234c37fce1b89801d50e94ae38060e46f8f3e0d0f91",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-95c4eff82675b41f9d99796cb1dafc994c221c7c5080a972994c00c8717f7bff",
  "pack": {
    "byteSha256": "3c9b3e6881ff59c6f9293d7225044010b70351d65a8584a4278a4306f5b3f03f",
    "stateRoot": "sha256-a03bb7f22523b62ce5aec234c37fce1b89801d50e94ae38060e46f8f3e0d0f91"
  }
}
```

A [verified receipt](../../docs/guides/receipt-bundle.md) checks integrity
and replay. It cannot establish whether a test ran, whether the observations
are true or whether the evidence suffices for this decision. For using the
citation downstream, see [verified answers](../../docs/guides/verified-answer.md).

All example code and original synthetic data are [Apache-2.0](../../LICENSE).
