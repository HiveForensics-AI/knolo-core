# pack-harmonyos-app-development

An original, redistributable Knolo V5 Knowledge Image for maintaining
HarmonyOS applications, built from five short practice notes written
for this pack. It shows the full pack workflow: build the image,
mount it with the read-only MCP server, run one query, export the
portable receipt, and verify and cite it.

The notes distil shipping experience: ArkUI state management, the
Stage model and UIAbility lifecycle, permissions and privacy review,
signing and AppGallery release, and responsive layout across device
types. They are written for an agent that edits HarmonyOS code and
configuration, so each note is organised around decisions and the
traps behind them rather than API listings.

The pack ships with the checker its notes describe.
`check-module.mjs` validates a `module.json5` declaration
mechanically: the entry ability named by `mainElement` exists, every
ability has a `srcEntry`, permission names live in the
`ohos.permission.*` namespace, duplicates are flagged, and
user-grant permissions carry a `reason` and a `usedScene`. It runs
against a synthetic fixture, so an agent that mounts the pack can
also run the exact code the notes talk about.

The image is local-first and deterministic. It does not call a model,
and it does not download anything. The fixture is synthetic; the pack
contains no client data, no credentials, and no private transcripts.

## What it contains

- `sources/arkui-state-management.md` — `@State` / `@Prop` / `@Link`
  / `@Provide` / `@Consume` chosen by data flow, nested-object
  observation, and the V1/V2 boundary.
- `sources/stage-model-ability-lifecycle.md` — UIAbility lifecycle
  order, `Want` parameters as untrusted input, launch types, and
  where routing stops and abilities start.
- `sources/permissions-and-privacy.md` — system-grant versus
  user-grant permissions, `reason` / `usedScene`, asking late,
  permission-free pickers, and ACL surprises.
- `sources/signing-and-store-release.md` — debug versus release
  certificate and profile, bundle name and version code identity
  rules, and AppGallery submission shape.
- `sources/responsive-layout-breakpoints.md` — width breakpoints
  over device checks, `vp` / `fp` units, runtime window changes,
  and honest `deviceTypes` declarations.
- `check-module.mjs` — the `module.json5` declaration checker the
  notes describe, with `check-module.test.mjs` unit tests.
- `fixtures/module.json5` — a synthetic entry module covering every
  bucket: a clean system-grant permission, a justified user-grant
  permission, one missing its reason, a duplicate declaration, a
  malformed permission name, and an ability with no `srcEntry`.

## Pin

Built from the sources in this directory, the image is deterministic:

- SHA-256: `aeeadb31f0b2a43b582050eba3a308581642541a7b66dfcf44ff6d79f8b616ad`
- stateRoot: `sha256-60a1da738427837981112fe4b3001cd4604c813318a7af2995a9f5bff91200a5`

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already
built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-harmonyos-app-development/run.mjs
node --test examples/pack-harmonyos-app-development/check-module.test.mjs
node examples/pack-harmonyos-app-development/check-module.mjs examples/pack-harmonyos-app-development/fixtures/module.json5
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`
for the permissions note, then runs `knolo receipt export`,
`knolo receipt verify`, and `knolo receipt cite`. It fails if the
receipt does not verify with `decision: allow`, if the cite state
root does not match the pin, if a one-byte change to the image still
verifies, or if the checker summary drifts from the hand-counted
fixture buckets. It writes nothing outside its temporary directory.

A run prints one line, for example:

```json
{
  "sha256": "aeeadb31f0b2a43b582050eba3a308581642541a7b66dfcf44ff6d79f8b616ad",
  "stateRoot": "sha256-60a1da738427837981112fe4b3001cd4604c813318a7af2995a9f5bff91200a5",
  "receiptId": "qr_6b29e2a4af8444abb9f8b59c",
  "integrity": "record-and-replay",
  "decision": "allow",
  "checker": {
    "moduleName": "entry",
    "moduleType": "entry",
    "deviceTypes": 2,
    "abilities": 2,
    "mainElementOk": true,
    "missingSrcEntry": 1,
    "permissions": 5,
    "duplicatePermissions": ["ohos.permission.CAMERA"],
    "malformedPermissionNames": 1,
    "userGrantMissingReason": 1,
    "userGrantMissingUsedScene": 0
  }
}
```

The `receiptId` changes per run. The `sha256` and `stateRoot` are
stable for these sources; re-run to reproduce them from your own
checkout.

## What a receipt means

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it
returns hits. `knolo receipt verify` checks the bundle against the
image bytes, the state root, and the policy root, and replays the
query plan. `decision: allow` means the policy allowed the query; it
does not mean the note is correct. A receipt is an integrity check.
It does not mean a claim is proven.

`knolo receipt cite` prints a `knolo-verified-answer-v1` object that
names the bundle hash and the pack pin. It does not cover an answer
sentence.

## License

The source notes, the checker, and the fixture are Apache-2.0, the
license of this repository.
