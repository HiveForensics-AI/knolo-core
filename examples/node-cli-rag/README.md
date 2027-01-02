# node-cli-rag

This example targets the v4 CLI workflow: inspect, verify, migrate, and receipt
output are available alongside normal deterministic queries.

The CLI also exposes read-only V5 Knowledge Image inspection and the KIP-0026
Studio management snapshot. See the [V5 roadmap](../../docs/ROADMAP.md).

Minimal CLI retrieval flow using workspace `@knolo/cli`.

```bash
npm install
npm run build-pack && npm run query
```

`smoke.mjs` is an offline smoke test for that flow. It runs the real CLI —
`knolo build`, `query` with `--receipt`, `verify`, `inspect`, and `explain`
against the written receipt — in a throwaway copy of this directory, so the
`dist/` pack and receipt the commands write never touch the working tree. It
also checks the failing paths: querying before the pack exists, and building
with an unsupported source. Run it with `node examples/node-cli-rag/smoke.mjs`
from a checkout where the workspace packages are built; the root `npm test`
runs it too.

---

## License

Apache-2.0
