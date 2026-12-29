# Backup restore evidence pack

This Apache-2.0 Knowledge Pack helps an agent review a synthetic backup
chain and a reported restore drill. It covers chain continuity, matching
drill evidence to a backup, and explicit backup and drill freshness limits.
The notes and fixture are original and contain no private data.

The accompanying checker only evaluates the supplied metadata. It does not
hash backup bytes, validate a storage provider, decrypt data, run a restore,
or prove a drill happened. A Knolo receipt verifies the query record and
replay, not the truth of the guidance or the underlying backup evidence.

| Image pin  | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| SHA-256    | `96b9491dbaa3a5f5d34cce963f0772b4ffd5c6966154acd03f637887ab09a059`        |
| State root | `sha256-a3b3ecd7c034f3e34635242c88722372fe1d18c234cccdf6eaf18c519ad5d864` |

`verification/skills.v5` is the exported image, with its policy, redacted
query receipt, and recorded verify/cite outputs alongside it.

## Run the checker

With Node.js 20 or newer, from the repository root:

```bash
node --test examples/backup-restore-pack/check.test.mjs
node examples/backup-restore-pack/check.mjs examples/backup-restore-pack/fixture.json
```

The fixture reports `ok: true`. Change the second entry's `parentId` to
demonstrate a broken chain, or change the drill's `backupId` to demonstrate
a mismatched drill. Invalid input and failed checks exit nonzero. Times must
be canonical UTC timestamps; the caller supplies the evaluation time and
age limits. The checker accepts equality at an age limit.

## Verify and rebuild

Build the workspaces first, following the [contribution guide](../../CONTRIBUTING.md):

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
```

Verify the committed query receipt and produce its citation without
rebuilding or contacting a registry:

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/backup-restore-pack/verification/search.receipt.json --pack examples/backup-restore-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/backup-restore-pack/verification/search.receipt.json --pack examples/backup-restore-pack/verification/skills.v5
```

The recorded verify output reports `ok: true`, `integrity:
record-and-replay`, and `redactedCaller: true`. The citation identifies the
same image pin in `verification/cite.json`.

To rebuild from `skills/`, query the image through the local stdio MCP
server, export a redacted receipt, verify and cite it, and reject a modified
image:

```bash
node examples/backup-restore-pack/build-and-verify.mjs
```

This command uses a temporary publisher home and overwrites only the named
generated files in `verification/`. It does not publish to a registry or
include memory or transcripts. Receipt IDs and timestamps change on rebuild.

**AI disclosure:** GitHub Copilot authored and tested this example. The
human entrant must stand behind any submission and its Apache-2.0 license.
