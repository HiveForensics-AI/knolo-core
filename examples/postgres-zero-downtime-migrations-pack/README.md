# PostgreSQL Zero-Downtime Migrations pack

An original Apache-2.0 Knowledge Image for AI coding agents that write or
review PostgreSQL schema migrations. Agents routinely generate
`ALTER TABLE` and `CREATE INDEX` statements that are correct SQL but take an
`ACCESS EXCLUSIVE` or `SHARE` lock on a hot table and stall production. This
pack gives an agent the lock-safety rules to cite before it ships a migration:
which lock each statement takes, how a waiting lock blocks every query behind
it, and the concurrent, `NOT VALID`, and expand-contract patterns that avoid
long locks. It targets PostgreSQL 12 through 17 and names the version where a
behavior starts.

All notes were written from scratch for this pack. They contain no secrets,
no private data, no hosted dependencies, and no model output. The pack is
built and verified locally with `@knolo/box`, `@knolo/core`, and
`@knolo/cli`.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `2c57eaabecd9f4df12b36fab626e2eb7b35c81e446aa99f4c391fdb2b7e265d2`        |
| State   | `sha256-61e54fdebc4ea7d7622f86279bfb0c931e58f9bc588f9317df33f83bc412d86b` |
| Bytes   | 71,296                                                                    |
| Chunks  | 43                                                                        |
| License | Apache-2.0                                                                |

The committed image is [`verification/skills.v5`](verification/skills.v5).
[`verification/pins.json`](verification/pins.json) records the same pin, and
[`verification/export-report.json`](verification/export-report.json) records
a clean `knolo-box export --license Apache-2.0` publish check with no
findings.

## Contents

| Skill                                                                                            | What it covers                                                                                                                              |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [`lock-levels-and-queue-amplification`](skills/lock-levels-and-queue-amplification/SKILL.md)     | Table lock modes, lock queue amplification, `lock_timeout` with retry and backoff, `statement_timeout`, `pg_locks` inspection               |
| [`concurrent-indexes-and-constraints`](skills/concurrent-indexes-and-constraints/SKILL.md)       | `CREATE` / `DROP INDEX CONCURRENTLY`, `INVALID` index cleanup, `CHECK ... NOT VALID` + `VALIDATE`, `UNIQUE` / `PRIMARY KEY USING INDEX`     |
| [`safe-column-and-type-changes`](skills/safe-column-and-type-changes/SKILL.md)                   | Metadata-only `ADD COLUMN ... DEFAULT` vs volatile defaults, `SET NOT NULL` via a validated `CHECK`, rewrite vs binary-coercible types      |
| [`expand-contract-and-batched-backfills`](skills/expand-contract-and-batched-backfills/SKILL.md) | Expand-contract phases, dual-write triggers, keyset-paginated backfills, HOT updates, `fillfactor`, dead tuples, the xmin horizon           |
| [`partitioning-and-fk-lock-hazards`](skills/partitioning-and-fk-lock-hazards/SKILL.md)           | `FOREIGN KEY ... NOT VALID` locks on both tables, `ATTACH PARTITION` with a pre-validated `CHECK`, `DETACH ... CONCURRENTLY` and `FINALIZE` |

Each skill also has a short `knowledge/` runbook so it can be checked and
published on its own with `knolo skill check` and `knolo skill pack`.

## Rebuild and verify

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
node examples/postgres-zero-downtime-migrations-pack/build.mjs
node examples/postgres-zero-downtime-migrations-pack/verify.mjs
```

`build.mjs` builds `skills/` with a temporary publisher home
(`KNOLO_PACK_PUBLISHER` overrides it), runs `knolo-box init`, `build`,
`status`, `knolo verify`, and `knolo-box export --license Apache-2.0`, then
queries the image and writes every file in `verification/`:

| File                                                                      | Contents                                                               |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [`skills.v5`](verification/skills.v5)                                     | the pinned V5 Knowledge Image                                          |
| [`pins.json`](verification/pins.json)                                     | `sha256` and `stateRoot` pin                                           |
| [`policy.json`](verification/policy.json)                                 | deny-by-default policy that lets `box:reader` query and read chunks    |
| [`export-report.json`](verification/export-report.json)                   | publish check: license, zero findings                                  |
| [`search.receipt.json`](verification/search.receipt.json)                 | full `knolo-receipt-bundle-v1`, including the caller and record digest |
| [`search.verify.json`](verification/search.verify.json)                   | `knolo receipt verify` output for the full bundle                      |
| [`search.cite.json`](verification/search.cite.json)                       | `knolo receipt cite` output for the full bundle                        |
| [`redacted.receipt.json`](verification/redacted.receipt.json)             | shareable bundle exported with `--redact`                              |
| [`redacted.verify.json`](verification/redacted.verify.json)               | `knolo receipt verify` output for the redacted bundle                  |
| [`verified-answer.json`](verification/verified-answer.json)               | `knolo receipt cite` output for the redacted bundle                    |
| [`search.verify-tampered.json`](verification/search.verify-tampered.json) | five tampered copies and the error each one is rejected with           |

`verify.mjs` then checks the committed files:

1. `knolo skill check` passes for all five skills.
2. `skills.v5` matches the `sha256` and `stateRoot` in `pins.json` and passes
   the publish check with no findings.
3. `knolo receipt verify` and `knolo receipt cite` accept both bundles and
   reproduce the committed reports exactly.
4. Every tampered copy is rejected with the recorded error.
5. A clean rebuild into a temporary directory reproduces all eleven
   verification files byte for byte, including the image and both bundles.

Both scripts default to the repository two levels up. Set `KNOLO_REPO_ROOT`
to run them from a copy of the pack outside the repository.

## Verify a receipt directly

The recorded query is
`FROM chunk SEARCH "lock_timeout ACCESS EXCLUSIVE" LIMIT 5`. It returns five
chunks from four skills.

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/postgres-zero-downtime-migrations-pack/verification/search.receipt.json \
  --pack examples/postgres-zero-downtime-migrations-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_770c1f9e60af261a01ed335b",
  "byteSha256": "2c57eaabecd9f4df12b36fab626e2eb7b35c81e446aa99f4c391fdb2b7e265d2",
  "stateRoot": "sha256-61e54fdebc4ea7d7622f86279bfb0c931e58f9bc588f9317df33f83bc412d86b",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/postgres-zero-downtime-migrations-pack/verification/search.receipt.json \
  --pack examples/postgres-zero-downtime-migrations-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f42703c03429673f1bc1762f17c5803245b13c02d02a6f818661e1abc3afce19",
  "pack": {
    "byteSha256": "2c57eaabecd9f4df12b36fab626e2eb7b35c81e446aa99f4c391fdb2b7e265d2",
    "stateRoot": "sha256-61e54fdebc4ea7d7622f86279bfb0c931e58f9bc588f9317df33f83bc412d86b"
  }
}
```

## Share a redacted receipt

`knolo receipt export --redact` removes the caller and the record digest, so
the bundle can be posted in a pull request or an issue without naming the
agent or run that produced it. It still replays: the verifier re-runs the
query plan against the pinned image and re-evaluates the policy.

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/postgres-zero-downtime-migrations-pack/verification/redacted.receipt.json \
  --pack examples/postgres-zero-downtime-migrations-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_770c1f9e60af261a01ed335b",
  "byteSha256": "2c57eaabecd9f4df12b36fab626e2eb7b35c81e446aa99f4c391fdb2b7e265d2",
  "stateRoot": "sha256-61e54fdebc4ea7d7622f86279bfb0c931e58f9bc588f9317df33f83bc412d86b",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/postgres-zero-downtime-migrations-pack/verification/redacted.receipt.json \
  --pack examples/postgres-zero-downtime-migrations-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-edf35e1e72ef9d142f98f29e1ecedfa3486208442ed01d3229deb8117b24ed3d",
  "pack": {
    "byteSha256": "2c57eaabecd9f4df12b36fab626e2eb7b35c81e446aa99f4c391fdb2b7e265d2",
    "stateRoot": "sha256-61e54fdebc4ea7d7622f86279bfb0c931e58f9bc588f9317df33f83bc412d86b"
  }
}
```

Redaction does not remove the query text. See the
[receipt bundle guide](../../docs/guides/receipt-bundle.md#redaction) for the
exact fields.

## Tamper rejection

Each case changes one thing in a copy and runs `knolo receipt verify`
([`search.verify-tampered.json`](verification/search.verify-tampered.json)):

| Case                    | Change                                          | Rejected with                                                          |
| ----------------------- | ----------------------------------------------- | ---------------------------------------------------------------------- |
| `replayed-plan-changed` | query plan search term edited (redacted bundle) | `Receipt bundle query result mismatch: V5 query result root mismatch.` |
| `caller-changed`        | caller agent id edited (full bundle)            | `Receipt bundle record digest mismatch.`                               |
| `policy-widened`        | policy default changed from `deny` to `allow`   | `Receipt bundle policy root mismatch.`                                 |
| `hit-count-inflated`    | `hitCount` increased by one                     | `Receipt bundle hit count mismatch.`                                   |
| `image-byte-flipped`    | last byte of a copy of `skills.v5` inverted     | `Receipt bundle pack byte digest mismatch.`                            |

## Mount it as a second agent

Only the committed files are needed. Point a `knolo-mcp` mount at
`verification/skills.v5` with the pin above and `verification/policy.json`,
as in the
[Windows Node CI pack](../windows-node-ci-pack/README.md#mount-and-query-as-a-second-agent),
then ask `knolo_search` for terms such as `lock_timeout`,
`CONCURRENTLY`, `NOT VALID`, or `DETACH PARTITION`. Export the returned
`qr_` receipt with `knolo receipt export --redact` and attach it to the
migration review.

A receipt is an integrity check. It does not mean a claim is proven. It shows
which pinned text an agent retrieved; it does not show that a migration is
safe. Rehearse every migration on a production-sized copy and check the
PostgreSQL documentation for your server version.

## License

Apache-2.0, the same license as this repository ([`LICENSE`](../../LICENSE)).
The skills are original notes written for this pack. No memory, transcripts,
credentials, email addresses, or private paths are included, and the
`knolo-box export` publish check reported no findings
([`verification/export-report.json`](verification/export-report.json)).
