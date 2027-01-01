# Which commands does this Box release list?

A project locks `@knolo/box` to 0.1.1. Can it use the
[export step](../../docs/guides/pack-share-mount.md#export-the-shareable-scopes)?
Searching for `export 0.1.1` returns partial matches from several releases.
The 0.1.1 command list has no `export`. The 0.1.2 list does.

## Try it

Run from the repository root on Node 20 or later. After installing the
dependencies, the example works offline.

```sh
npm ci
npm run build --workspace @knolo/core --workspace @knolo/mcp --workspace @knolo/box
node examples/box-command-check/check.mjs examples/box-command-check/example-lock.json export
node examples/box-command-check/check.mjs examples/box-command-check/example-lock.json watch
node --test examples/box-command-check/smoke.mjs
```

The [sample lock entry](example-lock.json) pins 0.1.2. The answers are
`listed` for `export` and `absent` for `watch`. Use a project's npm
lockfile (format 2 or 3) in place of the sample. Add `--receipt lookup.json` to save a
redacted receipt for a matching release. Choose a new file.

The checker reads the top-level `node_modules/@knolo/box` entry. It sends
only the exact version to a local MCP server. It checks the returned text
against the byte range in the verified receipt, then compares the lock's
`integrity` with the npm archive digest. A different digest, a linked
workspace, a missing entry or an uncovered release gives `unknown`.
The lockfile stays out of the pack. The checker never runs the requested command to test for support.

## What's in the pack?

[Four public release records](releases/box.md) list the top-level commands
advertised by `@knolo/box` 0.1.1 through 0.1.4. Each links to its npm archive.
To check a row, compare the archive's SHA-512 with `integrity` and read the
`knolo-box` usage line in `package/dist/cli.js`. The checker tests membership
in that list. It cannot tell whether a command will succeed on a given project.

For a pinned release the checker rebuilds [files.v5](files.v5) with Box and
compares the bytes with the saved image. The example, records and pack use Apache-2.0.

## Replay the saved lookup

```sh
cd examples/box-command-check
node ../../packages/cli/bin/knolo.mjs receipt verify box-0.1.2.receipt.json --pack files.v5
node ../../packages/cli/bin/knolo.mjs receipt cite box-0.1.2.receipt.json --pack files.v5
```

Box 0.1.2 built the image. MCP 0.2.4 retrieved the 0.1.2 record with a limit
of one. CLI 6.2.11 exported the [receipt](box-0.1.2.receipt.json). The
receipt covers retrieval of that release record. The comparison with the
local lock entry is separate.

```text
verify  ok=true  decision=allow  integrity=record-and-replay  redactedCaller=true
        receiptId=qr_44dec8ea56fa4bcc8e3c9ac4
cite    version=knolo-verified-answer-v1
        bundleSha256=sha256-36c475d2bbae6b442cb839d73d262a25f1ad5085de7e2eeb766d8b483932c982
pack    byteSha256=837c1bfd68df3a185d6f7ee6990d2f353090bc9fceb753ed0b8eeb1cf58ddadc
        stateRoot=sha256-14daeb46e8f3024764951d9cc7e33fbb829e98f19101dd57b55be442aa7c9fc1
```
