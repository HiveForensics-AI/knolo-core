# Share a box image and mount it

`knolo-box` builds a pinned V5 Knowledge Image from local skills. A second
agent mounts a copy of that image and checks the pin. Knolo does not call a
model. The host owns the model. The server speaks stdio and does not open a
port. A missing config fails closed. A receipt is an integrity check.
`SATISFIED` is not a search result from these commands.

This smoke runs the workspace binaries for these published packages:

- `@knolo/cli@6.2.14`
- `@knolo/box@0.1.4`
- `@knolo/mcp@0.2.7`
- `@knolo/core@6.2.8`

The offline smoke is `node --test examples/pack-share/smoke.mjs`. It does
not call the public registry and it does not publish a pack.

## Install the plugin

On a Grok computer, install the skill and the MCP server with `--trust`:

```bash
# Host install. The smoke does not run this.
grok plugin install HiveForensics-AI/knolo-core#plugins/knolo-box --trust
```

The published server command is `npx -y @knolo/box@0.1.4 mcp`. `@knolo/box@0.1.4` includes `export`. `@knolo/box@0.1.1` includes `ensure-fresh` and has no `export` command. This checkout
uses `node packages/box/bin/knolo-box.mjs`. The smoke keeps that process off
the real home directory. On Windows, Node reads `USERPROFILE` instead of
`HOME`, so each step sets both.

## Build the skills image

`init` writes `box.config.json` for the home it sees. Point `--skills` and
`--managed-skills` at directories you choose. Leave `--memory` and
`--transcripts` unset. Empty memory and transcripts scopes are omitted, and
those images are not published. The build policy allows query and read for
principal `box:reader`. Leave that principal in place. Rebuilding the image
to change it would change the pin.

```bash
export HOME="$KNOLO_PACK_PUBLISHER"
export USERPROFILE="$HOME"
mkdir -p "$HOME/skills/refund-notes" "$HOME/managed-skills"
printf '%s\n' 'The packguide refund note says annual enterprise refunds stay within 30 days.' \
  > "$HOME/skills/refund-notes/SKILL.md"
node packages/box/bin/knolo-box.mjs init \
  --config "$HOME/box.config.json" \
  --skills "$HOME/skills" \
  --managed-skills "$HOME/managed-skills" \
  --agent publisher
node packages/box/bin/knolo-box.mjs build --config "$HOME/box.config.json"
node packages/box/bin/knolo-box.mjs status --config "$HOME/box.config.json"
node packages/cli/bin/knolo.mjs verify "$HOME/.knolo/box/skills.v5"
```

`build` writes `skills.v5`, `policy.json`, and `pins.json` under
`$HOME/.knolo/box/`. `pins.json` holds `sha256`, `stateRoot`, `builtAt`, and
the source digest for each scope that had text. `knolo-mcp.json` is the
publisher mount. `knolo-mcp-shared.json` is the same mount without memory
and transcripts. Both files use absolute paths on the publisher machine.

`knolo verify` checks the image bytes and the V5 roots on this machine.

## Export the shareable scopes

`knolo-box export` copies the pinned image bytes for `skills` and `files`.
It does not rebuild the image, so the copy keeps the `sha256` and
`stateRoot` in `pins.json`. Memory and transcripts stay out unless
`--allow-private` is set, and that choice is named in the report. The
command checks the copy with `verifyKnowledgeImageV5`, requires relative
chunk paths, and refuses a wider set of secret patterns. It prints the
report and writes the copy only when the check passes.

```bash
export HOME="$KNOLO_PACK_PUBLISHER"
export USERPROFILE="$HOME"
mkdir -p "$HOME/export"
node packages/box/bin/knolo-box.mjs export \
  --config "$HOME/box.config.json" \
  --out "$HOME/export" \
  --license Apache-2.0
cmp "$HOME/.knolo/box/skills.v5" "$HOME/export/skills.v5"
```

A host schedule that rebuilds and then exports is in
[Schedule a rebuild and republish](scheduled-rebuild.md). A second pack can
cite this image and leave its state root in place. See
[Cite a derived pack](compose-packs.md).

The publisher can start the server from that config:

```bash
# Server
export HOME="$KNOLO_PACK_PUBLISHER"
export USERPROFILE="$HOME"
node packages/box/bin/knolo-box.mjs mcp --config "$HOME/box.config.json"
```

`mcp` inherits stdio. It does not proxy JSON-RPC.

## Publish one scope

Publish the exported skills image, or `files.v5` when that scope was built.
Publish those bytes as they were built. Memory and transcripts stay on the
publisher machine.

```bash
# Network. The smoke does not run this.
node packages/cli/bin/knolo.mjs publish "$KNOLO_PACK_PUBLISHER/export/skills.v5" \
  --slug refund-notes \
  --version 1.0.0 \
  --license Apache-2.0 \
  --publisher hiveforensicsai \
  --category general
```

`knolo publish` sends the file to `https://hub.knolo.dev`. A V5 image is
checked locally before the account request. A finding stops the publish.
The credential check scans chunk and source text, JSON such as migrated claims
and agent prompts, and text in metadata payloads and object metadata. Preflight
decodes canonical CBOR metadata before scanning its text fields and scalars.
CBOR byte strings and other opaque binary data are outside the text scan. For a
finding in a non-chunk object, the report names the rule, object kind, and
object ID without showing the matched value.
The upload still needs a stored `kno_…` token. Issue
[#275](https://github.com/HiveForensics-AI/knolo-core/issues/275) is this
export and the pre-publish check.

Share the published Hub id plus the skills `sha256` and `stateRoot` from
`pins.json`. `refund-notes` stays the local fixture name in this smoke. A
pack that is already on Hub is
`hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0`.

A read-only list of `https://hub.knolo.dev/api/v1/packs` on 2027-01-01
includes 126 packs with `artifactVerified: true`. The `verifierVersion`
values on that list are `5.1.0`, `5.5.0`, and `6.2.5`. The public example
packs on that list are
`hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0`,
`hiveforensicsai/solana-token-2022-security@1.0.0`,
`hiveforensicsai/windows-node-ci@1.0.0`,
`hiveforensicsai/legal-starter@1.0.0`, and
`hiveforensicsai/clinic-starter@1.0.0`. This guide did not upload the local
`refund-notes` fixture. It does not show that Hub accepts `skills.v5` from
`@knolo/box@0.1.1` built with `@knolo/core@6.2.3`. That gap stays with
[#275](https://github.com/HiveForensics-AI/knolo-core/issues/275) and
[#278](https://github.com/HiveForensics-AI/knolo-core/issues/278).

## Install the pin on the receiver

```bash
# Network. The smoke does not run this.
node packages/cli/bin/knolo.mjs add hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0
```

`knolo add hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0` downloads
the pack, checks `isKnowledgeImageV5` and `verifyKnowledgeImageV5`, and
writes `knolo.lock.json`. That download is the registry step. `knolo add
refund-notes ./skills.v5` writes a source path into `knolo.config.json`. It
does not copy the image and it does not write `knolo.lock.json`.

## Mount the copied image

Copy `skills.v5` and `policy.json`. Check the copy with `knolo verify`.
`knolo mount add` writes `knolo-mcp.json` with the absolute path, the pin,
and the principal the policy allows. For this image that principal is
`box:reader`. The receiver agent id is `--agent`. Issue
[#276](https://github.com/HiveForensics-AI/knolo-core/issues/276) is this
command. It does not rebuild the image. The publisher's `knolo-mcp.json`
stays on the publisher machine because its paths are absolute there.

```bash
export HOME="$KNOLO_PACK_RECEIVER"
export USERPROFILE="$HOME"
mkdir -p "$HOME/image" "$HOME/audit"
cp "$KNOLO_PACK_PUBLISHER/.knolo/box/skills.v5" "$HOME/image/skills.v5"
cp "$KNOLO_PACK_PUBLISHER/.knolo/box/policy.json" "$HOME/image/policy.json"
node packages/cli/bin/knolo.mjs verify "$HOME/image/skills.v5"
pin=$(node --input-type=module -e 'import { readFileSync } from "node:fs"; import path from "node:path"; const pins = JSON.parse(readFileSync(path.join(process.env.KNOLO_PACK_PUBLISHER, ".knolo/box/pins.json"), "utf8")); process.stdout.write(pins.scopes.skills.sha256);')
node packages/cli/bin/knolo.mjs mount add "sha256:${pin}" \
  --path "$HOME/image/skills.v5" \
  --policy "$HOME/image/policy.json" \
  --config "$HOME/knolo-mcp.json" \
  --id skills \
  --agent receiver \
  --audit-dir "$HOME/audit"
```

## Ask the server

A start with no config fails closed:

```bash
# This fails. A missing config fails closed.
node packages/mcp/bin/knolo-mcp.mjs
```

Start the receiver against the copied image:

```bash
# Server
export HOME="$KNOLO_PACK_RECEIVER"
export USERPROFILE="$HOME"
node packages/mcp/bin/knolo-mcp.mjs --config "$HOME/knolo-mcp.json"
```

The smoke speaks MCP `2025-11-25` on that stdio stream. It calls
`knolo_search` with `packguide refund`, then `knolo_get`, `knolo_verify`,
and `knolo_status`. `knolo_search` writes `audit/<receiptId>.json` before it
returns the hit. The receipt id starts with `qr_`. The file `version` is
`openclaw-knolo-query-v1`.

## Explain the receipt

`knolo explain` checks a V5 query result whose `version` is `1`. The audit
file is the MCP envelope. Its nested `queryResult` is the object explain
accepts. Passing the audit file itself fails:

```bash
# This fails. The audit envelope is not a V5 query result.
export HOME="$KNOLO_PACK_RECEIVER"
export USERPROFILE="$HOME"
node packages/cli/bin/knolo.mjs explain "$KNOLO_PACK_AUDIT" --pack "$HOME/image/skills.v5"
```

Copy `queryResult` out, then explain that file against the same image:

```bash
export HOME="$KNOLO_PACK_RECEIVER"
export USERPROFILE="$HOME"
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';

const receipt = JSON.parse(readFileSync(process.env.KNOLO_PACK_AUDIT, 'utf8'));
if (receipt.version !== 'openclaw-knolo-query-v1') {
  throw new Error(`unexpected receipt version ${receipt.version}`);
}
writeFileSync(
  `${process.env.HOME}/query-result.json`,
  `${JSON.stringify(receipt.queryResult, null, 2)}\n`
);
JS
node packages/cli/bin/knolo.mjs explain "$HOME/query-result.json" --pack "$HOME/image/skills.v5"
```

Explain prints `verified: true` and the same `stateRoot` as the pin. Issue
[#277](https://github.com/HiveForensics-AI/knolo-core/issues/277) is a
portable receipt bundle. This guide does not add that command. There is no
`knolo explain` for the audit envelope itself.
