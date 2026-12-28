# Compose two open Knowledge Packs

This runnable demo builds two small, original Apache-2.0 skill packs, builds a
separate derived pack, then creates a composition sidecar that cites both
source images. It verifies the composition and writes/verifies an unsigned
`cited` attestation. No registry, network, signing key, or private data is used.

The source text in `packs/` and `derived/` is Apache-2.0 licensed under the
repository's root `LICENSE`. The `.v5` images and composition are generated in
a temporary directory and removed when the command exits; no generated
binaries are committed.

From the repository root, after installing dependencies and building the
workspaces, run:

```bash
node examples/compose-packs/two-source-smoke.mjs
```

The script uses the checked-out `@knolo/box` and `@knolo/cli` commands. It
prints each image's `stateRoot`, the `compositionRoot`, and the successful
`compose verify` / `attest verify` results. It also asserts that composing
leaves both source image bytes and all three image state roots unchanged.

A composition is a sidecar, not a merged Knowledge Image. The host is the
independently built derived image; the two source images remain members. The
attestation says `cited` only—it is not a signature, a query receipt, or proof
that the pack's statements are true. See [Cite a derived pack](../../../docs/guides/compose-packs.md)
for the command contract and [Composition](../../../docs/composition/README.md)
for the format.
