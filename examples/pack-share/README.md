# Pack share smoke

Offline stand-in for a second machine. The commands and the network gaps are
in [Share a box image and mount it](../../docs/guides/pack-share-mount.md).

```bash
node --test examples/pack-share/smoke.mjs
```

The smoke does not call the public registry and it does not publish a pack.
Build `@knolo/core`, `@knolo/box`, `@knolo/tools`, and `@knolo/mcp` first.
`npm test` builds those workspaces before this file runs.
