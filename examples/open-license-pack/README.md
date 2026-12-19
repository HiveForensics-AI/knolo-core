# Open-license example Knowledge Pack

A small Knowledge Pack anyone may copy, built only from text written for
this example, with a receipt that verifies and cites against the shipped
image. The four source texts in [`sources/`](sources/) are original to
this repository and Apache-2.0, like the rest of the tree. Nothing was
scraped, and the pack contains no memory and no transcripts.

The topic is reading a paper map: contour lines, magnetic declination,
triangulation, and scale. Each source file becomes one chunk.

## The pin

`node build.mjs` builds the V5 image from the sources. The build is
deterministic — the same sources produce the same bytes — so the pin
below is stable until a source changes:

- sha256: `6097bed444943f25b66a1d8b4722b195ced99049936b91ff9ddb2dae6a409765`
- stateRoot: `sha256-096635e53619a417585771c9fd5bfe40f1ee52a41c0330e31268715e595e9d05`

If you edit a source, rebuild and update these two lines; the smoke fails
when the recorded pin no longer matches a fresh build.

## Build and search

```bash
node examples/open-license-pack/build.mjs ./pack-out
```

This writes `pack.v5`, `policy.json`, and a ready `knolo-mcp.json` (mount
id `open-license-pack`, principal `mcp:reader`, deny-default policy with
query and read allowed on chunks) into `./pack-out`. Serve it with the
published server or the workspace build:

```bash
npx -y @knolo/mcp@0.2.4 --config ./pack-out/knolo-mcp.json
```

## Export, verify, and cite a receipt

Search once (the smoke searches for `contour lines`), then run the three
receipt commands from the [receipt bundle guide](../../docs/guides/receipt-bundle.md)
against `@knolo/cli` 6.2.11:

```bash
knolo receipt export qr_… --config ./pack-out/knolo-mcp.json --out bundle.json
knolo receipt verify bundle.json --pack ./pack-out/pack.v5
knolo receipt cite bundle.json --pack ./pack-out/pack.v5
```

`cite` prints a `knolo-verified-answer-v1` object naming the bundle hash
and this pack's pin. The object covers the bundle and the pin, not an
answer sentence. A receipt is an integrity check. It does not mean a
claim is proven. The [pack share guide](../../docs/guides/pack-share-mount.md)
covers handing the image itself to another machine.

## Run the offline smoke

```bash
node --test examples/open-license-pack/smoke.mjs
```

The smoke rebuilds the pack into a temporary directory, checks the build
against the pin recorded above, searches through the workspace MCP
server, and runs export, verify, and cite with the workspace CLI. Build
`@knolo/core`, `@knolo/mcp`, and `@knolo/cli` first. No network, no
model.

---

## License

Apache-2.0
