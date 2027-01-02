# Research pack

This example builds a research pack from files on disk. It does not call a model, download an image, or publish to Hub.

```bash
npm run build --workspace @knolo/core
node examples/research-pack/run.mjs
```

Run it from the repository root. The script writes a temporary image, checks the composition record and the stored graph, searches the question, and runs `knolo verify` and `knolo research verify`. It does not write `knolo.lock.json`.

The image file is the handoff. A second agent mounts that file with the read-only MCP server. See [Research packs](../../docs/guides/research-packs.md).

## Smoke test

`smoke.mjs` runs `run.mjs` from the repository root the way this README
documents it and pins the one line it prints, the cited pack's `stateRoot`.
A change to that value means the sources, the kar-v6 contracts, or the
packaging code changed; update the pin together with the example. The smoke
also checks that the demo writes nothing beside itself. The root `npm test`
runs it.

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/cli
node --test examples/research-pack/smoke.mjs
```
