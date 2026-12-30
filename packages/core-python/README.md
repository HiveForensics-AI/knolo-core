# `knolo` — V5-compatible Python runtime

**Compatibility status:** V5 Knowledge Image verification, deterministic
lexical object queries, and read-only VQF-1 required object/event decoding,
with the existing V1–V3 `.knolo` reader/query APIs preserved for compatibility.
Python does not implement V5 mutation, coordination, Studio, network
transport, or model execution. This package is `5.6.0`. It evaluates and
verifies public KAR V5 results and replays a KITE certificate from a
`knolo-kite-world-1` snapshot. It does not search an image while replaying
that certificate. It does not implement a pack builder, coverage reports,
Cortex, or composition. `SATISFIED` means the evidence requirements were met.
A receipt or a KITE certificate checks integrity. Neither means a claim is proven.

The staged cross-runtime plan is [`../../docs/ROADMAP.md`](../../docs/ROADMAP.md).

`knolo` is the pure-Python runtime for mounting existing `.knolo` packs and running deterministic lexical queries locally.

It is intentionally release-scoped for a portable, read-only V5 profile:

- local-first retrieval
- deterministic lexical retrieval
- no vector database
- no embeddings on the default query path
- no Python pack builder or V5 mutation API
- no LangChain or LlamaIndex integration
- no Node.js runtime dependency for mount/query
- no V4 receipt or analyzer-profile compatibility claim
- no V5 Studio management runtime

Packs are still built with `@knolo/core` in TypeScript, then mounted and queried from Python.

## Install

From this package directory:

```bash
python -m pip install -e ".[dev]"
```

For a normal install, omit the extra:

```bash
python -m pip install .
```

## Query

```python
from knolo import mount_pack, query

pack = mount_pack("tests/fixtures/simple.knolo")
hits = query(pack, "alpha beta", top_k=5)

for hit in hits:
    print(hit.block_id, hit.score, hit.text)
```

You can also mount bytes directly:

```python
from pathlib import Path
from knolo import mount_pack_from_bytes

pack = mount_pack_from_bytes(Path("tests/fixtures/simple.knolo").read_bytes())
```

## V5 Knowledge Images

The Python runtime mounts and verifies the shared V5 image contract without a
Node.js dependency at query time:

```python
import base64
from pathlib import Path

from knolo import mount_knowledge_image_v5, query_knowledge_image_v5

fixture = Path("conformance/v5/knowledge-image-v5.fixture.base64")
image = mount_knowledge_image_v5(base64.b64decode(fixture.read_text()))
hits = query_knowledge_image_v5(image, "hello", top_k=5)
print(image.state_root, hits[0].text)
```

`verify_knowledge_image_v5()` returns the verified state root, commit digest,
and active superblock. V5 verification is fail-closed for truncated images,
invalid superblocks, non-canonical CBOR, segment digest mismatches, object or
event identity mismatches, and root mismatches. `query_knowledge_image_v5()`
is a deterministic lexical query over UTF-8 object payloads; policy, authority,
receipts, synchronization, and writes remain host/runtime responsibilities.

The reader accepts the shared compressed object and event fixtures under
`conformance/vqf1/` and verifies their logical segment digests and roots. Python
does not emit VQF bytes; TypeScript remains the canonical encoder.

## Portable receipt bundles

`verify_receipt_bundle_v1()` checks a `knolo-receipt-bundle-v1` file, the
portable bundle written by `knolo receipt export`, against a local V5 image.
It follows `verifyKnoloReceiptBundleV1` in `@knolo/core`: the same report on
success and the same error message on failure. A query bundle is replayed
against the image (query result roots, policy decision, returned evidence
ranges, and record digest). An evidence bundle checks the record digest and
the image pins; it does not replay the tool.

```python
from pathlib import Path

from knolo import cite_receipt_bundle_v1, parse_receipt_bundle_json, verify_receipt_bundle_v1

raw = Path("refund.receipt.json").read_bytes()
report = verify_receipt_bundle_v1(parse_receipt_bundle_json(raw), "skills.v5")
print(report.to_dict())

# The knolo-verified-answer-v1 object that `knolo receipt cite` prints.
print(cite_receipt_bundle_v1(raw, "skills.v5").answer)
```

The same checks run from the command line:

```bash
python -m knolo.receipt_bundle_cli verify refund.receipt.json --pack skills.v5
python -m knolo.receipt_bundle_cli cite refund.receipt.json --pack skills.v5
```

A failed check raises `ReceiptBundleError`, and the command exits 1 with
nothing on stdout. Integers outside the JavaScript safe range are rejected,
since Python would otherwise read them exactly where `JSON.parse` rounds
them. Nothing is downloaded, and the image is not rebuilt.
A receipt is an integrity check. It does not mean a claim is proven.

## Release Readiness

The package publishes from GitHub release events via Trusted Publishing. No secret-based PyPI credentials are required in CI.

Before a release, run:

```bash
python -m pytest
python -m build
python -m twine check dist/*
```

A manual upload fallback is still available when needed:

```bash
python -m twine upload dist/*
```

See [`RELEASE.md`](./RELEASE.md) for the release checklist.

## Fixture Regeneration

The committed fixture at `tests/fixtures/simple.knolo` is what tests use, so the test suite does not need Node.js at runtime.

To regenerate the fixture from the checked-in corpus, run the root helper script from the repo root:

```bash
node scripts/regenerate-python-fixture.mjs
```

The script reads `tests/fixtures/corpus/intro.md`, `runtime.md`, and `other.md`, then rewrites the committed binary fixture. Pass `--check` to verify that the committed bytes match the corpus without rewriting.

## API

The public package exports:

- `mount_pack(source)`
- `mount_pack_from_bytes(data)`
- `query(pack, q, ...)`
- `KnoloError`
- `InvalidPackError`
- `PackStats`
- `PackMeta`
- `Pack`
- `QueryOptions`
- `Hit`
- `mount_knowledge_image_v5(source)`
- `query_knowledge_image_v5(image, query, ...)`
- `verify_knowledge_image_v5(source)`
- `KnowledgeImageV5`
- `KnowledgeImageVerificationV5`
- `KnowledgeObjectV5`
- `KnowledgeHitV5`
- `InvalidKnowledgeImageError`
- `tokenize()`
- `normalize()`
- `verify_receipt_bundle_v1(bundle, image)`
- `cite_receipt_bundle_v1(raw_bundle, image)`
- `parse_receipt_bundle_json(raw)`
- `ReceiptBundleError`
- `evaluate_kar_v5(image, sidecar_json, proposition, plan_json)`
- `verify_kar_v5(image, sidecar_json, proposition, plan_json, claimed_json)`
- `replay_kite_certificate(world_json, certificate_json)`
- `__version__`

`evaluate_kar_v5` returns `SATISFIED` when the declared evidence requirements
were met. `UNSATISFIED_EVIDENCE_REQUIREMENTS` is a completed evaluation.
`replay_kite_certificate` recomputes the derivation from the snapshot. A
`BOUND_EXCEEDED` result has no certificate.

## Current Scope

- Public KAR V5 evaluate and verify
- KITE certificate replay from a declared world snapshot
- No Python pack builder or V5 writer
- No semantic reranking
- No embeddings or vector database integration on the default path
- No Node.js runtime dependency at query time
- No LangChain or LlamaIndex adapters in this package
- No V5 Studio, sync transport, authorization, or authority administration
