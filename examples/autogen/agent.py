"""AutoGen / AG2 helpers for pinned Knolo Knowledge Images.

Supports both:
1. AutoGen MCP stdio tools via ``autogen_ext.tools.mcp.mcp_server_tools`` and
   ``@knolo/mcp@0.2.7`` (see ``build_autogen_mcp_agent``).
2. Local Python runtime tools via ``PinnedKnoloToolkit`` over the read-only
   ``knolo`` Python V5 runtime (usable with AutoGen ``AssistantAgent`` tools or
   AG2 ``register_for_llm`` / ``register_for_execution``).

The host owns the model. Importing this module does not connect and does not
call a model.
"""

from __future__ import annotations

import hashlib
import hmac
import re
from pathlib import Path
from typing import Any, Callable

try:
    from . import server
except ImportError:
    import server

_HEX64 = re.compile(r"^[0-9a-f]{64}$")


def _import_knolo() -> Any:
    import knolo

    return knolo


class PinnedKnoloToolkit:
    """Read-only, pin-verified Knolo toolset for AutoGen and AG2 agents.

    Every call verifies the local image bytes against the pinned SHA-256 digest
    and V5 state root before serving results. Any mismatch fails closed.
    """

    def __init__(
        self,
        image_path: Path,
        expected_sha256: str,
        expected_state_root: str,
        image_id: str = "glama-demo",
    ) -> None:
        resolved = Path(image_path)
        if not resolved.is_absolute():
            raise ValueError("image_path must be an absolute path.")
        digest = expected_sha256.strip().lower()
        if not _HEX64.match(digest):
            raise ValueError("expected_sha256 must be a 64-character hex digest.")
        root = expected_state_root.strip()
        if not root.startswith("sha256-"):
            raise ValueError("expected_state_root must start with 'sha256-'.")
        if not isinstance(image_id, str) or not image_id.strip():
            raise ValueError("image_id must be a non-empty string.")
        self.image_path = resolved
        self.expected_sha256 = digest
        self.expected_state_root = root
        self.image_id = image_id.strip()

    def _load_verified(self) -> tuple[Any, str]:
        knolo = _import_knolo()
        raw = self.image_path.read_bytes()
        actual_sha = hashlib.sha256(raw).hexdigest()
        if not hmac.compare_digest(actual_sha, self.expected_sha256):
            raise ValueError(
                f"IMAGE_INVALID: sha256 pin mismatch for {self.image_id}"
            )
        verification = knolo.verify_knowledge_image_v5(raw)
        if not verification.valid:
            raise ValueError(
                f"IMAGE_INVALID: V5 verification failed for {self.image_id}"
            )
        image = knolo.mount_knowledge_image_v5(raw)
        if not hmac.compare_digest(image.state_root, self.expected_state_root):
            raise ValueError(
                f"IMAGE_INVALID: stateRoot pin mismatch for {self.image_id}"
            )
        return image, actual_sha

    def knolo_status(self) -> dict[str, Any]:
        """Return mount status for the pinned Knolo Knowledge Image."""
        image, actual_sha = self._load_verified()
        return {
            "mounts": [
                {
                    "imageId": self.image_id,
                    "path": str(self.image_path),
                    "sha256": actual_sha,
                    "stateRoot": image.state_root,
                    "objectCount": len(image.objects),
                    "status": "ready",
                }
            ],
            "note": server.RECEIPT_DISCLAIMER,
        }

    def knolo_verify(self) -> dict[str, Any]:
        """Verify image bytes and V5 state root against the configured pins."""
        image, actual_sha = self._load_verified()
        return {
            "results": [
                {
                    "imageId": self.image_id,
                    "valid": True,
                    "sha256": actual_sha,
                    "stateRoot": image.state_root,
                    "commitDigest": image.commit_digest,
                }
            ],
            "note": server.RECEIPT_DISCLAIMER,
        }

    def knolo_search(self, query: str, limit: int = 4) -> dict[str, Any]:
        """Search the pinned Knowledge Image with deterministic lexical scoring."""
        if not isinstance(query, str) or not query.strip():
            raise ValueError("query must be a non-empty string.")
        if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1:
            raise ValueError("limit must be a positive integer.")
        knolo = _import_knolo()
        image, _ = self._load_verified()
        hits = knolo.query_knowledge_image_v5(image, query, top_k=limit)
        return {
            "imageId": self.image_id,
            "stateRoot": image.state_root,
            "hits": [
                {
                    "imageId": self.image_id,
                    "objectId": hit.object_id,
                    "kind": hit.kind,
                    "score": hit.score,
                    "stateRoot": image.state_root,
                    "excerpt": hit.text,
                    "meta": dict(hit.meta),
                }
                for hit in hits
            ],
            "note": server.RECEIPT_DISCLAIMER,
        }

    def knolo_get(self, object_id: str, state_root: str) -> dict[str, Any]:
        """Read one object from the pinned Knowledge Image at a verified stateRoot."""
        if not isinstance(object_id, str) or not object_id.strip():
            raise ValueError("object_id must be a non-empty string.")
        if not isinstance(state_root, str) or not state_root.strip():
            raise ValueError("state_root must be a non-empty string.")
        image, _ = self._load_verified()
        if not hmac.compare_digest(state_root.strip(), image.state_root):
            raise ValueError(
                f"IMAGE_INVALID: requested stateRoot does not match mounted pin for {self.image_id}"
            )
        for obj in image.objects:
            if obj.id == object_id:
                return {
                    "imageId": self.image_id,
                    "objectId": obj.id,
                    "kind": obj.kind,
                    "stateRoot": image.state_root,
                    "text": obj.bytes.decode("utf-8", errors="replace"),
                    "meta": dict(obj.meta),
                    "note": server.RECEIPT_DISCLAIMER,
                }
        raise KeyError(f"objectId not found in {self.image_id}: {object_id}")

    def as_callables(self) -> list[Callable[..., dict[str, Any]]]:
        """Return plain Python callables accepted by AutoGen and AG2 agents."""
        return [
            self.knolo_search,
            self.knolo_get,
            self.knolo_verify,
            self.knolo_status,
        ]


async def build_autogen_mcp_agent(
    model_client: Any,
    config: Path | None = None,
    name: str = "knolo_reader",
) -> Any:
    """Create an AutoGen AssistantAgent wired to @knolo/mcp over stdio.

    The caller supplies ``model_client``. This repository never calls a model.
    """
    from autogen_agentchat.agents import AssistantAgent
    from autogen_ext.tools.mcp import mcp_server_tools

    params = server.autogen_stdio_params(config)
    tools = await mcp_server_tools(params)
    return AssistantAgent(
        name=name,
        model_client=model_client,
        tools=tools,
        system_message=server.AGENT_INSTRUCTIONS,
    )


def register_ag2_tools(
    caller_agent: Any,
    executor_agent: Any,
    toolkit: PinnedKnoloToolkit,
) -> list[str]:
    """Register pinned Knolo Python tools onto AG2 caller and executor agents."""
    descriptions = {
        "knolo_search": "Search the pinned Knolo Knowledge Image.",
        "knolo_get": "Read a verified object by object_id and state_root.",
        "knolo_verify": "Verify the pinned Knowledge Image digest and state root.",
        "knolo_status": "Show the mounted Knowledge Image status.",
    }
    registered: list[str] = []
    for fn in toolkit.as_callables():
        tool_name = fn.__name__
        desc = descriptions[tool_name]
        caller_agent.register_for_llm(name=tool_name, description=desc)(fn)
        executor_agent.register_for_execution(name=tool_name)(fn)
        registered.append(tool_name)
    return registered
