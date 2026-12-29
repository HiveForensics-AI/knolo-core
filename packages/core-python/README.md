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
event identity mismatches, and root mismatches. Policy, authority, receipts,
synchronization, and writes remain host/runtime responsibilities.

The reader accepts the shared compressed object and event fixtures under
`conformance/vqf1/` and verifies their logical segment digests and roots. Python
does not emit VQF bytes; TypeScript remains the canonical encoder.

### Choose the query language before passing agent input

The same string can be search text or a structured query. In the fixture above,
the object has kind `metadata` and its payload contains only `hello`.

```python
from knolo import execute_knowledge_query_v5, search_knowledge_image_v5

# A search box should always return a list of lexical hits.
hits = search_knowledge_image_v5(image, "from hello", kind="metadata", top_k=5)
assert hits[0].text == "hello"
assert search_knowledge_image_v5(image, "FROM metadata") == []

# A query editor should always parse EQL and return a structured result.
result = execute_knowledge_query_v5(image, "FROM metadata")
assert result.hits[0].object_id == hits[0].object_id
```

Use `search_knowledge_image_v5` for free text. It applies the existing tokenizer,
ranking, `kind`, `min_score` and `top_k` options. Use `execute_knowledge_query_v5`
for EQL, including multiline expressions. Invalid EQL raises `ValueError`.
Set result limits in EQL with `LIMIT`. For an agent tool, publish separate
operations for the search box and query editor. Pass the original string
to the selected operation. A JSON array of tokens raises `ValueError` in
lexical search. An empty or whitespace-only string returns an empty list.

Run `python -m pytest -q tests/test_v5_query_routes.py` from
`packages/core-python` to check both routes. The test compares the EQL
object IDs and roots to the shared `conformance/v5/query-v1.fixture.json`
on six input forms, including a mounted image and a filesystem path.

The original `query_knowledge_image_v5` retains automatic detection for
existing callers. A leading `FROM ` can switch its result from a list to a
`KnowledgeQueryResultV5` even when a person intended ordinary words.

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
- `search_knowledge_image_v5(image, query, ...)`
- `execute_knowledge_query_v5(image, expression)`
- `verify_knowledge_image_v5(source)`
- `KnowledgeImageV5`
- `KnowledgeImageVerificationV5`
- `KnowledgeObjectV5`
- `KnowledgeHitV5`
- `InvalidKnowledgeImageError`
- `tokenize()`
- `normalize()`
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
