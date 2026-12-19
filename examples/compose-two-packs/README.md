# Compose two packs smoke

Newcomer demo for citing two source packs from one derived pack. The
steps, the expected output, and the failure case are in
[Compose two open packs](../../docs/guides/compose-two-packs.md).

```bash
node --test examples/compose-two-packs/smoke.mjs
```

The smoke runs every bash step in the guide in a temporary directory and
checks that both source images keep their file hashes through the build,
cite, and attest steps. It does not call the public registry and it does
not publish a pack. Build `@knolo/core` and `@knolo/box` first. For one
source instead of two, see
[examples/compose-packs](../compose-packs/smoke.mjs).
