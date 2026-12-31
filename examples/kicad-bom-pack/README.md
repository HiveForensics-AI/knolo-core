# KiCad BOM U7 substitution

Refs #294 · Lane 3 · Apache-2.0

For U7 require the exact footprint, pad map and listed rating. Crossed pins can route input to output even when the outline fits. Hold for missing fields. Synthetic training data only.

Use `cases.json` as the review sheet. Record 0 is the baseline and record 1
is the counterexample whose **query** is exported. The last record omits
a required value. Every retrieved record must have the expected ID and
revision r1 before its fields are evaluated. A match only means the listed
fields pass this exercise. No simulation, physical safety or standards
compliance is established.

From the repository root with Node 24 and npm:

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
node examples/kicad-bom-pack/smoke.mjs
cd examples/kicad-bom-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

The smoke builds a skills-only image, mounts it over stdio, runs search
and get, then copies the receipt and image to a fresh receiver directory.
All 5 cases passed, including the missing-value hold. Replay and cite
succeeded and a one-byte image edit failed verification. See
[output](verification/output.txt). A receipt checks integrity only.
To retain a new image and bundle, pass a new directory as the smoke argument.
Temporary paths and receipt IDs vary. See the repository guides for
[sharing](../../docs/guides/pack-share-mount.md) and
[replay](../../docs/guides/receipt-bundle.md).

- sha256 `57f5a332eb10577b179b1aba20ba6e6db16e9606ca600fd90e6156166d21d672`
- stateRoot `sha256-4095994b268489479beca2f872fc9aa49085e544ea3989e1ac9ddb6be8a14615`
