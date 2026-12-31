# USB-C PD fixed profile

Refs #294 · Lane 3 · Apache-2.0

For one fictional fixed profile require equal voltages and demand at or below both source and cable limits. Equality is allowed. Hold for missing fields. Synthetic training data only.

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
node examples/usb-c-pd-pack/smoke.mjs
cd examples/usb-c-pd-pack/verification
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

- sha256 `2d5b3b8e98e992b044a234d6d5a7d2f7942a7bea531f7498d5ef223385f16b9a`
- stateRoot `sha256-9d486f4eee91eee578c9a547029a2821fd6ed4aa524f4e5502628e3d7648d81c`
