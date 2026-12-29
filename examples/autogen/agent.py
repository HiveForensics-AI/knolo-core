"""AutoGen / AG2 integration for searching and verifying a pinned Knolo V5 image.

The host owns the model. Importing this module does not call a model, does not
require network access, and does not start an MCP server.

Supports two local-first modes:
1. Direct Python runtime (`packages/core-python` / `knolo`): zero Node.js
   dependency at query time, fail-closed V5 verification and SHA-256 pinning,
   deterministic lexical search, and optional local audit receipt logging.
2. MCP stdio mode (`@knolo/mcp@0.2.4`): helper for `autogen-ext[mcp]` using
   `KNOLO_MCP_CONFIG` (and optional `KNOLO_MCP_COMMAND` / `KNOLO_MCP_ARGS`).
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from knolo import (
    InvalidKnowledgeImageError,
    KnowledgeImageV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
    verify_knowledge_image_v5,
)

PUBLISHED_MCP_PACKAGE = "@knolo/mcp@0.2.4"
RECEIPT_VERSION = "knolo-autogen-query-v1"
INTEGRITY_NOTE = (
    "A receipt checks image pin and runtime integrity. "
    "It does not mean a claim is proven."
)
SYSTEM_INSTRUCTIONS = (
    "Answer from knolo_search and knolo_get only. Include each receiptId and "
    "objectId in the reply. A receipt means the image pin and integrity check "
    "ran; it does not mean a claim is proven. Do not invent passages."
)


class PinMismatchError(ValueError):
    """Raised when an image's SHA-256 or V5 state root does not match its pin."""


class AuditUnavailableError(RuntimeError):
    """Raised when the configured audit directory cannot be written."""


@dataclass(frozen=True)
class ImagePin:
    """Immutable cryptographic pin for a local Knolo V5 Knowledge Image."""

    sha256: str
    state_root: str | None = None


def load_image_bytes(image_path: Path) -> bytes:
    """Read raw V5 Knowledge Image bytes from a `.knolo` or `.base64` file."""
    raw = image_path.read_bytes()
    if image_path.suffix == ".base64":
        return base64.b64decode(raw.decode("utf-8"))
    return raw


class PinnedKnoloRuntime:
    """Fail-closed local-first Knolo V5 runtime exposing AutoGen/AG2 tools."""

    def __init__(
        self,
        image_path: Path,
        pin: ImagePin,
        audit_dir: Path | None = None,
    ) -> None:
        self._image_path = Path(image_path)
        self._pin = pin
        self._audit_dir = Path(audit_dir) if audit_dir is not None else None
        self._raw_bytes = load_image_bytes(self._image_path)
        self._image_sha256 = hashlib.sha256(self._raw_bytes).hexdigest()

        # Fail closed on pin mismatch before mounting or serving any tools.
        if self._image_sha256.lower() != self._pin.sha256.lower():
            raise PinMismatchError(
                f"IMAGE_INVALID: sha256 mismatch "
                f"(expected {self._pin.sha256}, got {self._image_sha256})"
            )

        self._verification = verify_knowledge_image_v5(self._raw_bytes)
        if not self._verification.valid:
            raise InvalidKnowledgeImageError(
                "IMAGE_INVALID: V5 verification returned valid=False"
            )
        if (
            self._pin.state_root is not None
            and self._verification.state_root != self._pin.state_root
        ):
            raise PinMismatchError(
                f"IMAGE_INVALID: state_root mismatch "
                f"(expected {self._pin.state_root}, "
                f"got {self._verification.state_root})"
            )

        self._image: KnowledgeImageV5 = mount_knowledge_image_v5(self._raw_bytes)
        self._objects_by_id = {obj.id: obj for obj in self._image.objects}

    @property
    def image_sha256(self) -> str:
        return self._image_sha256

    @property
    def state_root(self) -> str:
        return self._image.state_root

    @property
    def commit_digest(self) -> str:
        return self._verification.commit_digest

    def _emit_receipt(
        self,
        tool_name: str,
        query_text: str,
        object_ids: list[str],
    ) -> dict[str, Any]:
        canonical = json.dumps(
            {
                "tool": tool_name,
                "imageSha256": self._image_sha256,
                "stateRoot": self._image.state_root,
                "commitDigest": self._verification.commit_digest,
                "query": query_text,
                "objectIds": object_ids,
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        receipt_id = "rcpt-" + hashlib.sha256(canonical).hexdigest()[:16]
        receipt: dict[str, Any] = {
            "version": RECEIPT_VERSION,
            "receiptId": receipt_id,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "tool": tool_name,
            "imageSha256": self._image_sha256,
            "stateRoot": self._image.state_root,
            "commitDigest": self._verification.commit_digest,
            "query": query_text,
            "objectIds": object_ids,
            "note": INTEGRITY_NOTE,
        }
        if self._audit_dir is not None:
            try:
                self._audit_dir.mkdir(parents=True, exist_ok=True)
                receipt_path = self._audit_dir / f"{receipt_id}.json"
                receipt_path.write_text(
                    json.dumps(receipt, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8",
                )
            except OSError as exc:
                raise AuditUnavailableError(
                    f"AUDIT_UNAVAILABLE: cannot write receipt to {self._audit_dir}: {exc}"
                ) from exc
        return receipt

    def knolo_search(self, query: str, top_k: int = 5) -> str:
        """Deterministically search the pinned Knolo V5 image and return hits with a receipt."""
        hits = query_knowledge_image_v5(self._image, query, top_k=max(1, int(top_k)))
        hit_dicts = [
            {
                "objectId": hit.object_id,
                "kind": hit.kind,
                "score": hit.score,
                "excerpt": hit.text,
                "meta": hit.meta,
            }
            for hit in hits
        ]
        receipt = self._emit_receipt(
            tool_name="knolo_search",
            query_text=query,
            object_ids=[h["objectId"] for h in hit_dicts],
        )
        return json.dumps(
            {
                "hits": hit_dicts,
                "receipts": [receipt],
                "note": INTEGRITY_NOTE,
            },
            sort_keys=True,
        )

    def knolo_get(self, object_id: str) -> str:
        """Fetch an exact object payload by object_id from the pinned Knolo V5 image."""
        obj = self._objects_by_id.get(object_id)
        if obj is None:
            return json.dumps(
                {"error": "NOT_FOUND", "objectId": object_id},
                sort_keys=True,
            )
        text = obj.bytes.decode("utf-8", errors="replace")
        receipt = self._emit_receipt(
            tool_name="knolo_get",
            query_text=object_id,
            object_ids=[obj.id],
        )
        return json.dumps(
            {
                "objectId": obj.id,
                "kind": obj.kind,
                "text": text,
                "meta": obj.meta,
                "receipts": [receipt],
            },
            sort_keys=True,
        )

    def knolo_verify(self) -> str:
        """Re-verify the pinned Knolo V5 image integrity and return verification metadata."""
        fresh_bytes = load_image_bytes(self._image_path)
        fresh_sha = hashlib.sha256(fresh_bytes).hexdigest()
        if fresh_sha.lower() != self._pin.sha256.lower():
            return json.dumps(
                {
                    "valid": False,
                    "error": "IMAGE_INVALID",
                    "expectedSha256": self._pin.sha256,
                    "actualSha256": fresh_sha,
                },
                sort_keys=True,
            )
        ver = verify_knowledge_image_v5(fresh_bytes)
        pin_ok = (
            self._pin.state_root is None or ver.state_root == self._pin.state_root
        )
        return json.dumps(
            {
                "valid": bool(ver.valid and pin_ok),
                "imageSha256": fresh_sha,
                "stateRoot": ver.state_root,
                "commitDigest": ver.commit_digest,
                "activeSuperblock": ver.active_superblock,
                "note": INTEGRITY_NOTE,
            },
            sort_keys=True,
        )

    def knolo_status(self) -> str:
        """Return mount status, cryptographic pin, and object count for the pinned image."""
        return json.dumps(
            {
                "mounted": True,
                "imagePath": str(self._image_path),
                "imageSha256": self._image_sha256,
                "stateRoot": self._image.state_root,
                "commitDigest": self._verification.commit_digest,
                "objectCount": len(self._image.objects),
                "auditDir": str(self._audit_dir) if self._audit_dir else None,
            },
            sort_keys=True,
        )

    def tools(self) -> list[Callable[..., str]]:
        """Return the four standard read-only Knolo tool callables."""
        return [
            self.knolo_get,
            self.knolo_search,
            self.knolo_status,
            self.knolo_verify,
        ]


def mcp_config_path() -> Path | None:
    """Resolve `KNOLO_MCP_CONFIG` as an absolute path when using `@knolo/mcp`."""
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def mcp_server_command() -> tuple[str, list[str]]:
    """Resolve the `@knolo/mcp` stdio command and arguments."""
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    raw_args = os.environ.get("KNOLO_MCP_ARGS")
    if raw_args is None:
        args = ["-y", PUBLISHED_MCP_PACKAGE]
    else:
        parsed = json.loads(raw_args)
        if not isinstance(parsed, list) or not all(
            isinstance(item, str) for item in parsed
        ):
            raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
        args = list(parsed)
    return command, args


def build_autogen_mcp_params(config: Path | None = None) -> Any:
    """Build `autogen_ext.tools.mcp.StdioServerParams` for `@knolo/mcp@0.2.4`."""
    from autogen_ext.tools.mcp import StdioServerParams  # type: ignore[import-not-found]

    resolved = mcp_config_path() if config is None else config
    if resolved is None:
        raise ValueError("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    command, args = mcp_server_command()
    return StdioServerParams(
        command=command,
        args=[*args, "--config", str(resolved)],
    )


def build_autogen_agent(model_client: Any, runtime: PinnedKnoloRuntime) -> Any:
    """Build an AutoGen (`autogen-agentchat >= 0.4`) AssistantAgent with Knolo tools."""
    from autogen_agentchat.agents import AssistantAgent  # type: ignore[import-not-found]
    from autogen_core.tools import FunctionTool  # type: ignore[import-not-found]

    function_tools = [
        FunctionTool(fn, description=(fn.__doc__ or fn.__name__))
        for fn in runtime.tools()
    ]
    return AssistantAgent(
        name="knolo_reader",
        model_client=model_client,
        tools=function_tools,
        system_message=SYSTEM_INSTRUCTIONS,
    )


def build_ag2_agents(
    llm_config: dict[str, Any], runtime: PinnedKnoloRuntime
) -> tuple[Any, Any]:
    """Build an AG2 (`ag2` / `autogen`) ConversableAgent pair with Knolo tools."""
    from autogen import ConversableAgent  # type: ignore[import-not-found]

    reader = ConversableAgent(
        name="knolo_reader",
        system_message=SYSTEM_INSTRUCTIONS,
        llm_config=llm_config,
        human_input_mode="NEVER",
    )
    executor = ConversableAgent(
        name="knolo_executor",
        llm_config=False,
        human_input_mode="NEVER",
    )
    for fn in runtime.tools():
        description = fn.__doc__ or fn.__name__
        reader.register_for_llm(name=fn.__name__, description=description)(fn)
        executor.register_for_execution(name=fn.__name__)(fn)
    return reader, executor
