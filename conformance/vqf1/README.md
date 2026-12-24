# VQF-1 conformance fixtures

This directory contains the shared fixtures for the opt-in VQF-1 codecs. The
portable contract currently covers required object and event segments read by
TypeScript, Rust, and Python. [`manifest.json`](manifest.json) records the
fixture roots, segment digests and flags, physical bytes, and decoded counts.

- `required-object-vqf.fixture.base64` exercises the compressed object segment.
- `required-event-vqf.fixture.base64` exercises the compressed event segment.
- `noncanonical-bodies.json` holds one canonical image and rewrites of its
  object and event bodies that decode to the same payload with the same state
  root. Every reader must mount the first and reject the rest. Regenerate it with
  `node emit-noncanonical-bodies.mjs` after building `@knolo/core`; `--check`
  reports drift.
- `optional-query-index.fixture.base64` remains an optional, skip-compatible
  query-index prototype.

The lexical postings codec is TypeScript runtime-only and is not represented by
these portable fixtures. See [`../../docs/VQF1_FORMAT_FREEZE.md`](../../docs/VQF1_FORMAT_FREEZE.md)
and [`../../docs/VQF1_LEXICAL_STATUS.md`](../../docs/VQF1_LEXICAL_STATUS.md).
