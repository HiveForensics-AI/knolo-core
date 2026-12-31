# SPICE transient comparison

Refs #294 · Lane 3 · Apache-2.0

Compare transient samples from zero at the same temperature and model revision. Require a positive integer nanosecond step dividing the reference step and coverage through the reference stop. No interpolation. Missing data yields hold.

The 2 ns grid through 500 ns has 251 points including zero. A 1 ns grid through 600 ns contains every required point, while a 1 ns grid ending at 499 ns misses the last one. This exercise assumes uniformly sampled output, not adaptive solver steps.

Use `cases.json` as the review sheet. Record 0 is the baseline and record 1
is the counterexample whose **query** is exported. The exported query is `stale model revision`. Every retrieved record must have the expected ID and
revision r1 before its fields are evaluated. A match only means the listed
fields pass this exercise. No simulation, physical safety or standards
compliance is established.

From the repository root with Node 24 and npm:

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
node --test examples/spice-revision-pack/decision.test.mjs
node examples/spice-revision-pack/smoke.mjs
cd examples/spice-revision-pack/verification
node ../../../packages/cli/bin/knolo.mjs receipt verify proof.json --pack skills.v5
node ../../../packages/cli/bin/knolo.mjs receipt cite proof.json --pack skills.v5
```

The smoke builds a skills-only image, mounts it over stdio, runs search
and get, then copies the receipt and image to a fresh receiver directory.
All 9 cases passed, including the missing-value hold. Replay and cite
succeeded and a one-byte image edit failed verification. See
[output](verification/output.txt). A receipt checks integrity only.
To retain a new image and bundle, pass a new directory as the smoke argument.
Temporary paths and receipt IDs vary. See the repository guides for
[sharing](../../docs/guides/pack-share-mount.md) and
[replay](../../docs/guides/receipt-bundle.md).

- sha256 `7bbba1c637a7adb25b1946846b4bf0e14276d9e0e361f8227c692cc3597bf867`
- stateRoot `sha256-1ce1b01fae604504df5f0c77eccedb554245be5df3a764aea35fa5731b479fa0`
