# Review bundle sizes with a portable Knolo receipt

Should a release note claim a saving of 102 or 104 gzip bytes? Three edits
saved 50, 24 and 28 bytes in separate builds of `@base-ui/react`. Together
they saved **104 bytes** (174,197 to 174,093). The difference was two bytes
for gzip and zero for parsed size. Use the combined measurement for a release
budget. A subpath such as `@base-ui/react/menu` is a separate import.

This [Apache-2.0](../../LICENSE) pack gives a second agent the measurements,
the comparison method and a subpath checklist. A receipt verifies which
evidence the agent retrieved. To check the measurements themselves, rebuild
the software.

## Verify the saved answer offline

From a built Knolo checkout, run these commands at the repository root.

```sh
v=examples/bundle-size-review/verification
node packages/cli/bin/knolo.mjs receipt verify "$v/search.receipt.json" --pack "$v/skills.v5"
node packages/cli/bin/knolo.mjs receipt cite "$v/search.receipt.json" --pack "$v/skills.v5"
```

Compare the results with [verify.json](verification/verify.json) and
[cite.json](verification/cite.json). The query was `combined gzip savings`.
The saved [receipt](verification/search.receipt.json) predates caller
commitments. Newer versions of the CLI report one extra field,
`"verificationLevel": "legacy-redacted"`. They replay the query and
authorization against the pinned pack. The archived receipt has no
record digest to check, so strict verification rejects it.

| Pin for [skills.v5](verification/skills.v5) | Value                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| sha256                                      | `b3c45a02ae8f0f0bcfff01b23125e0d7203c7e96d675ab465fba090fac02b305`        |
| stateRoot                                   | `sha256-4f93204103d6d6e6a2c567d9bf52875df85b2076b6bcf33c52069f8767f2b021` |

## Rebuild and query

For a fresh checkout, run `npm ci` and `npm run build` first. The example
then runs locally with no model, credentials or external service.

```sh
node --test examples/bundle-size-review/compare.test.mjs
node examples/bundle-size-review/run.mjs
```

The runner builds three review notes in a temporary home, exports only the
skills image with Knolo Box and mounts both pins in a separate MCP reader.
It checks the top excerpt, exports and replays a new receipt, compares image
bytes and checks that the saved receipt returns the same evidence. Receipt
IDs and timestamps can differ between runs.

For a fresh receipt with a caller commitment, the runner uses `--strict`
for both `verify` and `cite` and checks for `record-digest`. It keeps
the original files unchanged so the same example can also run on the
older CLI.

To use the published tools that produced the fixture, install them in a fresh
directory and run the same check from the repo.

```sh
tools=$(mktemp -d)
npm install --prefix "$tools" --ignore-scripts --save-exact @knolo/box@0.1.2 @knolo/mcp@0.2.4 @knolo/cli@6.2.11
node examples/bundle-size-review/run.mjs --packages "$tools/node_modules/@knolo"
```

## Try another measurement

[measurements.json](measurements.json) contains only local byte counts for
the five imports that changed among 129. Two baseline runs agreed. The source
was [Base UI at b90aefe](https://github.com/mui/base-ui/commit/b90aefe99ab5338c49aee5717b6d5451453583d3)
with [edit 1](https://github.com/mui/base-ui/commit/26ec0323416937c56b03bc4cc2671f2d436e8f05),
[edit 2](https://github.com/mui/base-ui/commit/672b5fd2bc453c23203c8d59b0b8c1f1cd63b7e2)
and [edit 3](https://github.com/mui/base-ui/commit/88799d22bdbb0ff922bee7b2be6ab73b3caca9cf)
applied separately and together in that order. With Node 24.24.0 and pnpm
12.25.1 on macOS arm64, build `@base-ui/utils` and `@base-ui/react` with
`pnpm --filter <package> build`, then run `pnpm size:snapshot`.

To adapt this example, copy the same set of import keys with integer `parsed`
and `gzip` byte counts from each `test/size-snapshot.json` into the fixture.
The optional `_metadata` record must agree across builds. The comparison
excludes it from the import count and all byte totals.
Choose the root `entry`, include at least two isolated builds and run
`node examples/bundle-size-review/run.mjs --record ./my-review` to write a
new directory. Review its contents before sharing.

See [sharing packs](../../docs/guides/pack-share-mount.md),
[portable receipts](../../docs/guides/receipt-bundle.md) and
[verified answers](../../docs/guides/verified-answer.md).
