# Fixture Regeneration

These fixtures cover the legacy Python compatibility profile. The package is
`5.6.0`. It evaluates public KAR V5 and replays a KITE certificate. It does
not implement composition. V5 byte and root fixtures
live under [`../../../../conformance/v5/`](../../../../conformance/v5/);
the implementation plan is [`../../../../docs/ROADMAP.md`](../../../../docs/ROADMAP.md).

`simple.knolo` (V3) and `simple-v4.knolo` (V4) are the committed binary fixtures used by the Python tests.

They are generated from the checked-in corpus files:

- `corpus/intro.md`
- `corpus/runtime.md`
- `corpus/other.md`
- `corpus/terms.md` (V4 only)

The root helper script `scripts/regenerate-python-fixture.mjs` rebuilds the fixtures with the existing `@knolo/core` TypeScript builder.

`simple-v4.expected.json` holds what `@knolo/core` reads from the V4 pack, and the BM25 hits for a few queries.

Tests mount the committed binaries directly, so Node.js is only needed when regenerating the fixtures, not at runtime.

From the repo root:

```bash
node scripts/regenerate-python-fixture.mjs
```

Pass `--check` to verify that the working tree bytes still match the corpus without rewriting the file.
# Legacy compatibility fixture

`simple.knolo` intentionally remains v3 for the Python runtime compatibility
profile. It is not the Phase 5 v4 TrustBench reference pack.
