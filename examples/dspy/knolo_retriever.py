"""Local, model-free retrieval for DSPy. Only use images you can read in full."""

from collections import defaultdict
from hashlib import sha256
from pathlib import Path

import dspy
from knolo import mount_knowledge_image_v5, query_knowledge_image_v5


class KnoloRetriever(dspy.Module):
    """Fuse ranked lexical searches while preserving evidence identity."""

    def __init__(self, path: Path, *, digest: str, state_root: str, k: int = 3):
        super().__init__()
        if type(k) is not int or k < 1:
            raise ValueError("k must be a positive integer")
        data = path.read_bytes()
        if sha256(data).hexdigest() != digest:
            raise ValueError("Image digest mismatch")
        self.image = mount_knowledge_image_v5(data)
        if self.image.state_root != state_root:
            raise ValueError("Image state root mismatch")
        self.k = k

    def forward(self, query: str | list[str]) -> dspy.Prediction:
        queries = [query] if isinstance(query, str) else query
        if not isinstance(queries, list) or not queries:
            raise ValueError("Supply a query or a non-empty list of queries")
        if any(not isinstance(q, str) or not q.strip() for q in queries):
            raise ValueError("Expected non-empty query strings")

        scores = defaultdict(float)
        passages = {}
        for text in dict.fromkeys(q.strip() for q in queries):
            # The Python API dispatches FROM-prefixed input to EQL. Keep
            # this adapter on lexical chunk search for a stable result type.
            if text.upper().startswith("FROM "):
                raise ValueError("FROM expressions are reserved for EQL")
            hits = query_knowledge_image_v5(self.image, text, kind="chunk", top_k=self.k)
            for rank, hit in enumerate(hits, start=1):
                # Reciprocal rank fusion avoids comparing raw BM25 scores
                # from different queries. Break ties by stable object ID.
                scores[hit.object_id] += 1 / (60 + rank)
                passages[hit.object_id] = hit.text

        ids = sorted(scores, key=lambda oid: (-scores[oid], oid))[: self.k]
        return dspy.Prediction(
            passages=[passages[oid] for oid in ids],
            object_ids=ids,
            state_root=self.image.state_root,
        )
