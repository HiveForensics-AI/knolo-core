# ElizaOS

An [ElizaOS](https://elizaos.ai) plugin that mounts a pinned local Knolo V5 Knowledge Image and answers a query with the roots a receipt can be checked against. The host owns the model. This plugin does not call one, does not read an API key, and does not contact a server.

## Files

- [`knolo-plugin.mjs`](knolo-plugin.mjs) - the plugin object and its `KNOLO_SEARCH` action.
- [`smoke.mjs`](smoke.mjs) - an offline smoke test that builds a tiny image and runs the action.

## Configuration

| Variable | Meaning |
| --- | --- |
| `KNOLO_IMAGE_PATH` | Absolute path to a V5 Knowledge Image built with `@knolo/box` or `knolo build`. |

## Install

The plugin is a plain ES module. Copy it into your ElizaOS character or plugin
directory and add it to the character's `plugins` list. It imports
`@knolo/core`, so install that package in the host workspace.

## Smoke test

From the repository root, after building `@knolo/core`:

```bash
npm run build --workspace @knolo/core
node examples/elizaos/smoke.mjs
```

`smoke.mjs` builds a two-chunk image in a temporary directory, runs
`KNOLO_SEARCH`, and checks that the returned `stateRoot` matches the mounted
image, that `resultRoot` is a `sha256-` digest, and that only the refunds chunk
matches. It also checks that an empty query is refused. It does not construct an
agent or call a model.

## What the action returns

```json
{
  "query": "enterprise refunds",
  "stateRoot": "sha256-...",
  "planRoot": "sha256-...",
  "resultRoot": "sha256-...",
  "hits": [{ "objectId": "sha256-...", "kind": "chunk" }]
}
```

A receipt is an integrity check. It does not mean a claim is proven.

---

## License

Apache-2.0
