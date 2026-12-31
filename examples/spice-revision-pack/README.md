# SPICE transient comparison

Refs #294 · Lane 3 · Apache-2.0

Compare only runs with identical model revision, temperature and analysis grid. An AC result cannot stand in for a transient run. Hold for missing fields. Synthetic training data only.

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
node examples/spice-revision-pack/smoke.mjs
cd examples/spice-revision-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

The smoke builds a skills-only image, mounts it over stdio, runs search
and get, then copies the receipt and image to a fresh receiver directory.
All 6 cases passed, including the missing-value hold. Replay and cite
succeeded and a one-byte image edit failed verification. See
[output](verification/output.txt). A receipt checks integrity only.
To retain a new image and bundle, pass a new directory as the smoke argument.
Temporary paths and receipt IDs vary. See the repository guides for
[sharing](../../docs/guides/pack-share-mount.md) and
[replay](../../docs/guides/receipt-bundle.md).

- sha256 `35688cdcb724e756b46c1736b579e50b1af112d0f87dc882ae2f028e1cae61ae`
- stateRoot `sha256-74b359a190e64d55c61cfddc505fa30f428b0f4ad982d4a7163bb811b24ac8a7`
