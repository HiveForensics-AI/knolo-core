# Query a pinned box image offline

This example is the shortest path from "a folder of notes on one machine" to
"an agent on another machine answers from those notes, and can prove which
bytes it read".

It uses only `@knolo/box`, the CLI and `@knolo/mcp`. There is no registry
call, no Hub account, no vector database and no network. The one thing that
travels between the two machines is a `skills.v5` file plus the digest that
names it.

```bash
npm install
npm run build
node examples/box-offline-query/run.mjs
```

The script runs in a temporary directory, so your real `~/.grok` and
`~/.knolo` are never opened. It was verified on Windows and spawns `node`
directly instead of `bash`, so it should run the same way on macOS and Linux.

## What it does

| Step | Machine | Action                                                         |
| ---- | ------- | -------------------------------------------------------------- |
| 1    | A       | Writes a small `skills/refund-notes/SKILL.md`                  |
| 2    | A       | `knolo-box init` + `build` pack that tree into a V5 image      |
| 3    | A       | Reads `pins.json`: `sha256` and `stateRoot` of the image       |
| 4    | A       | `knolo-box export` copies the pinned bytes unchanged           |
| 5    | →       | Only `skills.v5` and `policy.json` move to machine B           |
| 6    | B       | `knolo verify` the copy, then `knolo mount add` under the pin  |
| 7    | B       | `knolo-mcp` serves the mount over stdio MCP                    |
| 8    | B       | `knolo_search` → `knolo_get` → `knolo_verify` → `knolo_status` |

Step 4 checks the export byte-for-byte against the built image, and step 8
compares the `stateRoot` the server reports with the pin from step 3. Those
two checks are the point of the example: the pin is what makes the transfer
verifiable.

## Expected output

```text
[3/8] Read the pin: the digest that identifies this image
       ok  sha256   610680e06206eb35325681ab2cc499c2224e7c8bc5edf1cf35c5c0b05ad55eb8
       ok  stateRoot sha256-d6dd889f02d3cc50db834f7e8dcf7ace5648ce880ec3f95fc37a6ae9cc29be68

[8/8] Query like an agent would, then re-check the pin
       hit sha256-3cef4e68add67c7da2f96d1db38d5ae437f76474a08daafb4f0aa96d32f317e1
       source: skills/refund-notes/SKILL.md / locator: lines 1-5 / ...

Done. The image never left machine B, and no network was used.
```

Digests change between runs because the temp directory and build time are
part of the image metadata. The structure should not.

## Using the mount from a real agent

Step 7 starts the server itself so the handshake is visible. To hand the same
mount to Claude Code, Cursor or any other MCP client, keep the
`knolo-mcp.json` that `knolo mount add` wrote and register the server:

```bash
claude mcp add knolo -- node /path/to/knolo-core/packages/mcp/bin/knolo-mcp.mjs \
  --config /path/to/machine-b/knolo-mcp.json
```

The client then calls `knolo_search` with a normal question. Every hit carries
the `objectId` and `stateRoot` that `knolo_get` needs, and each search writes
a `qr_…` receipt into the mount's `audit` directory. The receipt is an
integrity record of what was read. It does not make the answer true.

## Relationship to the guide

[`docs/guides/pack-share-mount.md`](../../docs/guides/pack-share-mount.md) is
the reference for every flag and failure mode, and
[`examples/pack-share`](../pack-share/README.md) is a documentation smoke that
runs the guide's `bash` blocks under `node --test`. This example is the
readable companion: one script, no test framework, one command to run, and it
does not require `bash`.
