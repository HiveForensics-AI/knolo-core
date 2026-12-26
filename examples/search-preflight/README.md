# Will this host return the text my application needs?

A valid search receipt can describe a truncated excerpt. Check a receiver's
actual `knolo_search` response against a reviewed search before changing
adapter versions or shipping a new configuration.

## Try it offline

Use Node 22.13 or later. From the repository root, install and build once.

```sh
npm ci --ignore-scripts
npm run build
node examples/search-preflight/windows.mjs
node --test examples/search-preflight/smoke.mjs
```

The demo uses the [Windows CI pack](../windows-node-ci-pack/README.md).
It needs the explanation by hit 2 and the check command by hit 3.
The request asks for three hits. The host caps it at two and ends each
excerpt by byte 256. The explanation is 57 bytes short and the command is
absent. The receipt still verifies.

The demo tries a larger budget in isolation, then tests a smaller change.
A separate client checks the proposed settings with probing off. The demo
exits 0 when it reproduces both the failure and the fix. The CLI below
exits 1 for the same initial failure.

| Run     | Request limit | Host maxHits | maxExcerptBytes | Explanation | Command |
| ------- | ------------: | -----------: | --------------: | ----------- | ------- |
| Current |             3 |            2 |             256 | Short       | Absent  |
| Probe   |             6 |            6 |             512 | Covered     | Covered |
| Retest  |             3 |            3 |             313 | Covered     | Covered |

Append `ai-sdk`, `mastra` or `openai-agents` to the demo command to try
another adapter. The default is `mcp`. All four use Knolo Tools. MCP uses
a linked client and server in memory. The other adapters call their local
tool directly. There is no model, registry or external service in the check.

## Gate a real configuration

1. Choose a **trusted local config** with one static text mount, absolute
   image, policy and audit paths, and the agent ID for the search. See
   [pack sharing](../../docs/guides/pack-share-mount.md). Keep the agent's
   access list, principal and trusted image pins. Do not load a sender's
   config. This checks an isolated search, so use a dedicated test config.
2. Keep the reviewed caller-redacted search bundle and its independently
   approved [citation](../../docs/guides/verified-answer.md). Copy
   `bundleSha256` from that citation into your own review. Redaction
   retains the query. Only use material you can share with the selected
   host and anyone who can see the evidence files.
3. Save a local `review.json` with your mount ID and request limit. Start
   **without `probe`**. The default host allows 8 hits and 1,600 bytes per
   excerpt. Probe ceilings below those limits would be rejected.

To reproduce the demo, mount the [Windows pack](../windows-node-ci-pack/README.md)
as `skills` for `box:reader` in a separate test config. Set `maxHits` to 2
and `maxExcerptBytes` to 256 at the top level. The following review uses
the committed [receipt](../windows-node-ci-pack/verification/search.receipt.json)
and explicitly permits a wider probe.

```json
{
  "host": "mcp",
  "mount": "skills",
  "bundleSha256": "sha256-73206a322884277fd4cb74470ff1014d965c1f78f2165e14f7823710065569b7",
  "limit": 3,
  "need": [
    {
      "objectId": "sha256-4a8397a00a9f1a3da6c57cd3aed8b42ee83958fe7f58c2e0c2f02df5228cd8a6",
      "start": 197,
      "end": 313,
      "byRank": 2
    },
    {
      "objectId": "sha256-73fae442cb8e168aa04aa0daa9708a25d54f46972333535cdc9eaac067a670fc",
      "start": 155,
      "end": 244,
      "byRank": 3
    }
  ],
  "probe": { "limit": 6, "maxHits": 6, "maxExcerptBytes": 512 }
}
```

Ranges are zero-based UTF-8 byte offsets into each object, end excluded.
Each must be inside an original excerpt and contain complete characters.
Omit `need` to require every original excerpt. `byRank` is optional and
one-based. Set it to 1 for a passage your application must find first.

```sh
node examples/search-preflight/run.mjs knolo-mcp.json examples/windows-node-ci-pack/verification/search.receipt.json review.json
```

Pass an unused directory as the last argument to keep caller-redacted
bundles from verified runs. Without it the tool keeps no files. Each run
uses its own temporary audit directory. It never writes to the supplied
config or its audit directory.

| Exit | Meaning                                                        |
| ---- | -------------------------------------------------------------- |
| 0    | The current response covers every requirement.                 |
| 1    | The current response fails. A successful retest still exits 1. |
| 2    | The check could not run. Check files, pins, access and limits. |

### Read the result

`current.ranges` follows `need` in order. A range can be `covered`,
`absent`, `short` or `too-late`. The report includes the effective
`appliedLimit` from the new receipt, the match mode and the excerpt
bytes returned. Each response is checked against its own exported and
replayed receipt, including ordered IDs, ranges, roots and the actual
text bytes in the pinned image.

**Omit `probe` for a single search.** With explicit ceilings, a failing
search can trigger up to two extra searches. All ceilings must be at
least the current values. The wider search may expose additional text.
The observed ranks and required ends suggest a retest that leaves
already sufficient limits alone. A newly included hit may need up to
four bytes for its first character. Only a passing retest produces
`verifiedChanges`. Apply `request` fields to the search call and `config`
fields to the host, then run again without probing. The changes are
tested settings, with no guarantee of a global minimum.

If the larger budget still misses a passage or returns it too late,
examine the query, match mode and ranking. Increasing limits cannot
guarantee recovery. `failedStep` means a probe or retest could not be
verified. An initial search error, including a cap too small to decode
the first character, stops before probing.

This example accepts a complete text search with one prefix excerpt per
hit. It excludes empty references, EQL plans, partial authorization,
graph mounts, automatic rebuild and live reload. It checks delivery.
It grants no read access and does not establish the truth of a claim.
