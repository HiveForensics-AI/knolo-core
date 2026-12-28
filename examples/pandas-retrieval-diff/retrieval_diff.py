"""Compare the evidence returned by two pinned V5 images for a pandas worklist."""

from __future__ import annotations

import hashlib
from collections import deque
from dataclasses import dataclass

import pandas as pd
from knolo import KnowledgeQueryResultV5, mount_knowledge_image_v5, query_knowledge_image_v5


@dataclass(frozen=True)
class Snapshot:
    data: bytes
    sha256: str
    state_root: str

    def mount(self):
        if not isinstance(self.data, bytes):
            raise TypeError("Supply immutable image bytes")
        if hashlib.sha256(self.data).hexdigest() != self.sha256:
            raise ValueError("Image SHA-256 differs from the expected pin")
        image = mount_knowledge_image_v5(self.data)
        if image.state_root != self.state_root:
            raise ValueError("Image state root differs from the expected pin")
        return image


def _evidence(result: KnowledgeQueryResultV5) -> tuple:
    # Preserve retrieval order and supporting objects. Comparing only primary
    # IDs misses a changed JOIN. Comparing roots alone flags unrelated writes.
    return tuple((hit.object_id, hit.joined_object_ids) for hit in result.hits)


def _change(old: tuple, new: tuple) -> str:
    if not old:
        return "gained" if new else "empty"
    if not new:
        return "lost"
    return "stable" if old == new else "changed"


def compare(queries: pd.Series, before: Snapshot, after: Snapshot) -> pd.DataFrame:
    """Return one row per input, including misses. Duplicate index labels are OK."""
    if not isinstance(queries, pd.Series):
        raise TypeError("Expected a pandas Series of V5 EQL expressions")
    if queries.empty:
        raise ValueError("The review queue is empty")
    left, right = before.mount(), after.mount()
    cache = {}
    rows = []
    for position, expression in enumerate(queries):
        if not isinstance(expression, str) or not expression.lstrip().upper().startswith("FROM "):
            raise ValueError(f"Expected V5 EQL beginning with FROM at row {position}")
        if expression not in cache:
            try:
                old = query_knowledge_image_v5(left, expression)
                new = query_knowledge_image_v5(right, expression)
            except ValueError as exc:
                raise ValueError(f"Invalid V5 EQL at row {position}") from exc
            if not all(isinstance(item, KnowledgeQueryResultV5) for item in (old, new)):
                raise ValueError(f"Expected structured results at row {position}")
            if old.plan_root != new.plan_root:
                raise ValueError(f"Query plan changed at row {position}")
            a, b = _evidence(old), _evidence(new)
            cache[expression] = {
                "change": _change(a, b),
                "before_count": len(a),
                "after_count": len(b),
                "plan_root": old.plan_root,
                "before_state": left.state_root,
                "after_state": right.state_root,
                "before_result": old.result_root,
                "after_result": new.result_root,
                "before_hits": a,
                "after_hits": b,
            }
        rows.append(cache[expression])
    return pd.DataFrame(rows, index=queries.index)


def _valid_task(key: object) -> bool:
    return isinstance(key, str) and bool(key) and key == key.strip()


def affected(report: pd.DataFrame, dependencies: pd.DataFrame) -> pd.DataFrame:
    """Find downstream work reached from changed, gained or lost evidence.

    Edges run from upstream to downstream. Return one shortest path per
    (source row, downstream task). A cycle cannot enqueue a task twice.
    """
    edges: dict[str, list[str]] = {}
    for src, dst in dependencies[["upstream", "downstream"]].itertuples(index=False, name=None):
        if not all(_valid_task(key) for key in (src, dst)):
            raise ValueError("Dependency endpoints must be non-empty strings without outer whitespace")
        edges.setdefault(src, []).append(dst)
    rows = []
    for position, (source, change) in enumerate(report["change"].items()):
        if not _valid_task(source):
            raise ValueError("Use non-empty task names without outer whitespace as the report index")
        if not isinstance(change, str) or change not in ("stable", "empty", "gained", "lost", "changed"):
            raise ValueError("Expected a change label from compare()")
        if change in ("stable", "empty"):
            continue
        seen = {source}
        queue = deque([(source,)])
        while queue:
            path = queue.popleft()
            rows.append((position, source, change, path[-1], path))
            for task in edges.get(path[-1], ()):
                if task not in seen:
                    seen.add(task)
                    queue.append((*path, task))
    return pd.DataFrame(rows, columns=["row", "source", "change", "task", "path"])
