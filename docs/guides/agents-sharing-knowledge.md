# Two agents sharing knowledge

Knolo is the open framework AI agents use to share knowledge with one
another: pack it into a portable Knowledge Image, pin it by digest, mount
it locally, and prove what was used.

Knolo does not call a model, and it does not run either agent. The host
owns the model. A search hit is data. A receipt is an integrity check. It
does not mean a claim is proven.

The `description` fields in this repository use that wording. npm still
shows the previous descriptions until a later publish.

## 1. Pack knowledge or install a skill

Create a skill, put one knowledge file in it, check it, and pack it.
`init` creates an empty `knowledge/` directory. An empty directory checks
with no receipt and packs no `knowledge.v5`.

```bash
knolo skill init refund-policy
printf '%s\n' 'Annual enterprise refunds are available within 30 days.' \
  > refund-policy/knowledge/policy.md
knolo skill check refund-policy
knolo skill pack refund-policy --out dist/refund-policy.knolo-skill
```

`check` searches the first words of that file. With the file above, those
words are `annual enterprise refunds`. It prints a receipt id that starts
with `sr_` and the image state root. `pack` then writes `knowledge.v5`
plus the image SHA-256 and state root in `manifest.json`.

Or install a skill that is already on the hub:

```bash
knolo skill install acme/refund-policy
```

Install checks the archive SHA-256 and the pins inside the pack, then writes
the skill under `~/.knolo/skills` unless `--dir` says otherwise. The download
does not send a token.

A `.knolo` knowledge pack is a different catalog. Install one with
`knolo add`. Skill packs are not published with `knolo publish`.

A research pack is that same kind of image, built from local files and an
optional verified Cortex trace. See [Research packs](research-packs.md).
The server does not download it and does not run the research.

Box can turn a host agent's local skills into a pinned image:

```bash
knolo-box build
```

The commands, limits, and pin rules are in [Skills](../skills/README.md).
How Hub, Box, and MCP fit together is in
[Community hub](../hub/COMMUNITY.md).

## 2. Publish or pin by digest

Publish the skill pack to the hub:

```bash
knolo skill publish dist/refund-policy.knolo-skill
```

That send goes to `https://hub.knolo.dev` and needs a stored publish token.
Publishing the same pin again leaves the catalog row unchanged. A different
pin for the same name is refused.

For a directory on this machine, pass `--hub`:

```bash
knolo skill publish dist/refund-policy.knolo-skill --hub ./catalog
```

`--hub` does not call the hub. The hub stores the pack and the pin. It does
not run a model, and it does not answer questions.

The pin is the digest. A skill pack records the image SHA-256 and the state
root when `knowledge/` has files. A V5 image is also identified by its
`stateRoot`. Mount the bytes that match that pin.

## 3. The second agent mounts the image

The usual path is MCP. The image is already on disk. The server does not
download it.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

The server speaks stdio. It does not open a port. The caller is `agentId`
in the config file. Tool arguments cannot set it. That id must be listed in
the mount's `agents` array.

`@knolo/mcp@0.2.6` is the published server. Pins, policy checks, and
receipts come from `@knolo/tools`. Details are in the
[MCP README](../../packages/mcp/README.md). Box starts that same server
after a build. See the [Box README](../../packages/box/README.md).

## 4. A query returns a receipt id, and the next agent verifies the image

`knolo_search` returns hits and a receipt record: a receipt id (`qr_` plus
24 hex characters), the state root, the plan root, and the result root. The
server writes the receipt file in its audit directory before it returns
hits. That file stays on the machine that ran the query. MCP does not
return the file, and it has no tool that verifies it.

`knolo_verify` checks the mounted image bytes and V5 roots. A matching pin
stays valid. `knolo_get` reads one object at the state root from search.
The next agent proves which image it mounted by that pin and state root.

A receipt is an integrity check. It does not mean a claim is proven.
`SATISFIED` is not a search result from these tools, and it is not proof.
When a KAR check reports `SATISFIED`, the evidence requirements were met.
That does not mean the claim is true.

Each kept search term must appear as a whole word. An EQL `SEARCH` string
is a different matcher: every term is a substring.

### Can the second agent check a quote?

Suppose the first agent quotes “Annual enterprise refunds are available
within 30 days.” Send the hit's `excerpt` along with its `imageId`,
`objectId`, `stateRoot`, `start`, and `end`. The last two fields are byte
offsets. Copy them from the hit (`end` is exclusive).

The receiver needs read access to the same pinned image. Using the same
mount ID on both sides, it calls `knolo_verify` for that image, then passes
the five location fields to `knolo_get` and compares the returned `content`
with the quote. If “30 days” becomes “14 days”, the image still verifies
and the text comparison catches the edit. The receiver can do this without
the sender's local receipt file.

The [runnable TypeScript example](../../examples/openai_agents_js/README.md#run-the-offline-smoke)
checks both quotes in a second MCP session using the local refund fixture.

## 5. Hand a private image to one peer

Hub is the public catalog. A private image can move from one agent to
another on the local network. `knolo exchange` sends one V5 Knowledge Image
over HTTPS. `@knolo/core` checks the signed offer, the SHA-256, and the
state root ([KIP-0028](../../spec/KIP-0028-exchange-offer-v1.md)). The
transfer writes the image into the content cache. Mounting, skill
activation, Hub publication, and `knolo.lock.json` stay separate host
actions.

Set up each agent once. `init` writes the keys, the certificate, and
`exchange.json`, plus a card without secrets for the other agent. `trust`
adds that card ([details](../../packages/exchange/README.md#set-up-two-agents)).

```bash
knolo exchange init agent-a --listen 127.0.0.1:8443
knolo exchange init agent-b --listen 127.0.0.1:8444
knolo exchange trust agent-b/agent-b.peer.json --config agent-a/exchange.json
knolo exchange trust agent-a/agent-a.peer.json --config agent-b/exchange.json
```

Then hand over an image:

```bash
knolo exchange serve --config exchange.json
knolo exchange offer ./knowledge.knolo --to agent-b --config exchange.json
knolo exchange pull <offer-id> --from agent-a --config exchange.json
knolo exchange export ./knowledge.knolo --to agent-b --out ./handoff --config exchange.json
knolo exchange import ./handoff --config exchange.json
knolo exchange adopt <receipt-id> --store <file> --home ~/.knolo --config exchange.json
knolo exchange discover <handle> [--registry <url>]
knolo verify ~/.knolo/cache/sha256/<sha256>.knolo
knolo exchange inspect <receipt-id> --home ~/.knolo
```

`serve` binds the address in the config and writes `endpoint.json`. `offer`
registers a signed offer on that local server. `pull` accepts the offer,
downloads the bytes, and writes `~/.knolo/cache/sha256/<sha256>.knolo` plus
a receipt under `~/.knolo/exchange/receipts/`. `export` writes the same signed
offer and image into a directory. `import` checks that directory without
opening a socket, then writes the same cache and receipt. Receive policy names
the allowed senders, the artifact kind (`knowledge-image`), and the size limit.
Shipped configs keep `adopt` at `deny`. `knolo exchange adopt` opens a local
store only when that field is `allow`. Pull and import leave the cache
unmounted. A diverged store is left unchanged. `discover` reads a publisher's
public endpoint list from Hub and does not download a pack. A
[capsule](../../spec/KIP-0029-exchange-capsule-v1.md) can name a few objects
from a verified image. It does not mount a store or adopt the image.

The host adapter is
[`@knolo/exchange`](../../packages/exchange/README.md). Sync between replicas
that already share history stays on the V5 sync coordinator. The in-memory
sync adapter remains a test double
([host deployment](../V5_HOST_DEPLOYMENT.md)).
