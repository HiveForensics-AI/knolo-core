# KiCad BOM U7 substitution

Refs #294 · Lane 3 · Apache-2.0

For U7 require the same footprint and pad assignments. The reference voltage is a minimum rating. A higher rating cannot compensate for a crossed pad map. Missing data yields hold.

A 16 V rating clears the fictional 12 V threshold with the expected pad map. The same rating with IN and OUT swapped fails. Other electrical, thermal and manufacturing constraints remain outside this exercise.

Use `cases.json` as the review sheet. Record 0 is the baseline and record 1
is the counterexample whose **query** is exported. The exported query is `reversed input output pads`. Every retrieved record must have the expected ID and
revision r1 before its fields are evaluated. A match only means the listed
fields pass this exercise. No simulation, physical safety or standards
compliance is established.

From the repository root with Node 24 and npm:

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
node --test examples/kicad-bom-pack/decision.test.mjs
node examples/kicad-bom-pack/smoke.mjs
cd examples/kicad-bom-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

The smoke builds a skills-only image, mounts it over stdio, runs search
and get, then copies the receipt and image to a fresh receiver directory.
All 8 cases passed, including the missing-value hold. Replay and cite
succeeded and a one-byte image edit failed verification. See
[output](verification/output.txt). A receipt checks integrity only.
To retain a new image and bundle, pass a new directory as the smoke argument.
Temporary paths and receipt IDs vary. See the repository guides for
[sharing](../../docs/guides/pack-share-mount.md) and
[replay](../../docs/guides/receipt-bundle.md).

- sha256 `399551a8c2186b753ccf1721ec704c1102b54569451ca8587c32c3697ea7d0be`
- stateRoot `sha256-e96c73de43b3e0d83e97eb11adebd9fb7c1a8f9babba0781ba26c6be3a2e12d3`
