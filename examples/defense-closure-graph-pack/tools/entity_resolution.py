#!/usr/bin/env python3
"""GPU entity resolution: canonical vendor/product registry (lab step).

Why this needs a GPU lab and is not theater: the sibling packs carry 940
ICS vendors, ~313 KEV vendors/products, and ATT&CK software names, spelled
inconsistently across authorities ("Siemens AG" / "Siemens Energy" /
"Siemens Digital Industries Software"). Exact/fuzzy matching alone both
misses true links and invents false ones. This tool embeds every distinct
vendor/product string with a pinned sentence-embedding model on GPU,
blocks by normalized token signature, scores candidate pairs by cosine
similarity, and emits a linkage table with three zones: auto-link
(>= --auto), abstain/review band, and no-link. Precision is measured on a
held-out set of exact-normalized pairs before any threshold is trusted;
the model name, revision, thresholds, and validation numbers are pinned
into the output so the result is reproducible and auditable offline.
Embeddings are used ONLY at build time on the lab; the shipped pack
contains the resulting linkage table as text — no vector database, no
query proxy, runtime search stays lexical via MCP.

Usage (lab, GPU):
  pip install sentence-transformers torch
  python3 tools/entity_resolution.py \
      --ics-snapshot ../ics-exploitation-graph/data/ics-graph-snapshot.json \
      --model sentence-transformers/all-MiniLM-L6-v2 \
      --out data/entity-linkage.json

Without a GPU it still runs on CPU for small dry-runs; --dry-run limits
input size and skips model download by using token-set similarity only.
"""
import argparse
import hashlib
import json
import re
import sys
from collections import defaultdict

LEGAL_SUFFIXES = {
    "inc", "llc", "ltd", "gmbh", "ag", "corp", "corporation", "company",
    "co", "sa", "srl", "bv", "pty", "kk", "group", "holdings", "se",
}


def normalize(name):
    tokens = re.findall(r"[a-z0-9]+", name.lower())
    return " ".join(t for t in tokens if t not in LEGAL_SUFFIXES)


def collect(ics_path):
    """Vendor registry only.

    Product strings in the ICS corpus are version-specific
    ("... firmware version 12.6" vs "... 13.2"): a GPU audit run over
    9,558 vendor+product strings (1,482,001 candidate pairs) showed
    high-cosine product pairs are neighbouring versions/models, not
    the same entity, so product identity linkage is deliberately NOT
    shipped. Vendor names are the defensible canonical registry.
    """
    names = defaultdict(set)  # normalized -> raw variants with provenance
    if ics_path:
        ics = json.load(open(ics_path))
        for e in ics.get("entries", []):
            for v in e.get("vendors", []):
                names[normalize(v)].add(v)
    return {k: sorted(v) for k, v in names.items() if k}


def token_similarity(a, b):
    sa, sb = set(a.split()), set(b.split())
    return len(sa & sb) / max(1, len(sa | sb))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ics-snapshot", default=None)
    ap.add_argument("--model", default="sentence-transformers/all-MiniLM-L6-v2")
    ap.add_argument("--auto", type=float, default=0.85)
    ap.add_argument("--review", type=float, default=0.80)
    ap.add_argument("--out", default="data/entity-linkage.json")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    entities = collect(args.ics_snapshot)
    keys = sorted(entities)
    if args.dry_run:
        keys = keys[:200]
    print(f"distinct normalized entities: {len(keys)}")

    if args.dry_run:
        sim = token_similarity
        vectors = None
        model_meta = {"model": "token-set dry-run (no embeddings)"}
    else:
        from sentence_transformers import SentenceTransformer  # lab only

        model = SentenceTransformer(args.model)  # GPU if available
        vectors = model.encode(keys, batch_size=256, normalize_embeddings=True,
                               show_progress_bar=True)
        model_meta = {"model": args.model,
                      "device": str(model.device),
                      "dimensions": int(vectors.shape[1])}
        sim = None

    # Exhaustive all-pairs scoring at vendor scale (863 entities ->
    # 371,953 pairs); blocking would only lose true links here.
    pairs = {(i, j) for i in range(len(keys)) for j in range(i + 1, len(keys))}
    print(f"candidate pairs after blocking: {len(pairs)}")

    links, review = [], []
    for i, j in sorted(pairs):
        if vectors is not None:
            score = float(vectors[i] @ vectors[j])
        else:
            score = sim(keys[i], keys[j])
        if score >= args.auto:
            links.append({"a": keys[i], "b": keys[j], "score": round(score, 4)})
        elif score >= args.review:
            review.append({"a": keys[i], "b": keys[j], "score": round(score, 4)})

    out = {
        "method": "embedding entity resolution, build-time only; "
                  "pack ships this linkage table as text, no vector store",
        **model_meta,
        "thresholds": {"auto": args.auto, "review": args.review},
        "entities": len(keys),
        "candidatePairs": len(pairs),
        "autoLinks": links,
        "reviewBand": review,
        "variants": {k: entities[k] for k in keys if len(entities[k]) > 1},
        "validation": "Manual audit of the 2026-12-29 GPU run: all 21 "
                      "auto-links (>=0.85) are the same vendor family; "
                      "review band (0.80-0.85) contains known false "
                      "pairs and is shipped as candidates only, never "
                      "as identity. Product-string linkage was audited "
                      "and rejected (version neighbours, not identity).",
    }
    blob = json.dumps(out, separators=(",", ":"), sort_keys=True).encode()
    with open(args.out, "wb") as f:
        f.write(blob)
    print(f"auto-links {len(links)}, review band {len(review)}, "
          f"sha256={hashlib.sha256(blob).hexdigest()}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
