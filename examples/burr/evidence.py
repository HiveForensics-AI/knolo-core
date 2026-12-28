"""Resume a local Apache Burr lookup without storing quoted text in its state."""

import re
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

from burr.core import ApplicationBuilder, State, action, when
from burr.core.persistence import SQLitePersister
from knolo import (
    InvalidKnowledgeImageError,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
)


@dataclass(frozen=True)
class Lookup:
    path: Path
    sha256: str
    state_root: str
    phrase: str


def resolve(request: Lookup) -> tuple[dict | None, str]:
    # Bind the hash, mount and excerpt to one read, even if the path is replaced.
    data = request.path.read_bytes()
    if sha256(data).hexdigest() != request.sha256:
        raise ValueError("wrong image digest")
    image = mount_knowledge_image_v5(data)
    if image.state_root != request.state_root:
        raise ValueError("wrong state root")

    # Accept a simple phrase, never arbitrary EQL. A second hit means ambiguity.
    if not re.fullmatch(r"\w+(?: \w+)*", request.phrase):
        raise ValueError("expected words separated by single spaces")
    result = query_knowledge_image_v5(image, f'FROM chunk SEARCH "{request.phrase}" LIMIT 2')
    if len(result.hits) != 1:
        return None, ""
    object_id = result.hits[0].object_id
    chunk = next(obj for obj in image.objects if obj.id == object_id)
    return {
        "sha256": request.sha256,
        "stateRoot": image.state_root,
        "planRoot": result.plan_root,
        "resultRoot": result.result_root,
        "objectId": object_id,
    }, chunk.bytes.decode("utf-8")


@action(reads=[], writes=["status", "candidate"])
def locate(state: State, request: Lookup):
    try:
        candidate, _ = resolve(request)
        status = "queued" if candidate else "no_unique_match"
    except (OSError, ValueError, InvalidKnowledgeImageError):
        candidate, status = None, "invalid_source_or_phrase"
    return {"status": status}, state.update(status=status, candidate=candidate)


@action(reads=["candidate"], writes=["status"])
def quote(state: State, request: Lookup):
    try:
        current, text = resolve(request)
    except (OSError, ValueError, InvalidKnowledgeImageError):
        current = None
    if not current or current != state["candidate"]:
        return {"status": "stale"}, state.update(status="stale")
    # Burr persists state. The caller receives the excerpt only in the step result.
    return {"status": "matched", "text": text, **current}, state.update(status="matched")


def advance(database: Path, app_id: str, expected: str, request: Lookup) -> dict:
    """Run one step, closing the connection before returning to the caller."""
    with SQLitePersister.from_values(db_path=str(database)) as store:
        store.initialize()
        app = (
            ApplicationBuilder()
            .with_actions(locate, quote)
            .with_transitions(("locate", "quote", when(status="queued")))
            .with_identifiers(app_id=app_id, partition_key="support")
            .initialize_from(
                store, resume_at_next_action=True, default_state={}, default_entrypoint="locate"
            )
            .with_state_persister(store)
            .build()
        )
        pending = app.get_next_action()
        if pending is None or pending.name != expected:
            raise ValueError(f"no pending {expected} step for this job")
        _, result, _ = app.step(inputs={"request": request})
        return result
