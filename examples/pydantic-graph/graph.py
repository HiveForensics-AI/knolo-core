"""Typed Pydantic Graph workflow invoking @knolo/mcp@0.2.7 over stdio.

State transitions:
    VerifyImageNode -> SearchKnowledgeNode -> FetchPassageNode -> End

Uses `pydantic_graph` (BaseNode, End, Graph, GraphRunContext) when installed,
with a stdlib dataclass runner fallback so offline verification works with or
without optional pydantic-graph installed. Zero live LLM calls.
"""

from __future__ import annotations

import json
import math
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Generic, TypeVar

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.7"
EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]
GRAPH_TOOLS = [
    "knolo_cortex_verify",
    "knolo_kar_evaluate",
    "knolo_kar_verify",
]
RECEIPT_DISCLAIMER = (
    "A receipt is an integrity check; it does not mean a claim is proven."
)
_RECEIPT_ID_RE = re.compile(r"^qr_[a-f0-9]{24}$")
_STATE_ROOT_RE = re.compile(r"^sha256-[a-f0-9]{64}$")

StateT = TypeVar("StateT")
DepsT = TypeVar("DepsT")
OutT = TypeVar("OutT")

try:
    from pydantic_graph import BaseNode, End, Graph, GraphRunContext  # type: ignore
    USING_PYDANTIC_GRAPH = True
except ImportError:
    USING_PYDANTIC_GRAPH = False

    @dataclass
    class GraphRunContext(Generic[StateT, DepsT]):
        state: StateT
        deps: DepsT

    @dataclass
    class End(Generic[OutT]):
        data: OutT

    class BaseNode(Generic[StateT, DepsT, OutT]):
        async def run(self, ctx: GraphRunContext[StateT, DepsT]) -> Any:
            raise NotImplementedError

    @dataclass
    class GraphRunResult(Generic[OutT]):
        output: OutT

    class Graph(Generic[StateT, DepsT, OutT]):
        def __init__(self, nodes: tuple[type[BaseNode[Any, Any, Any]], ...]) -> None:
            self.nodes = nodes

        async def run(
            self,
            start_node: BaseNode[StateT, DepsT, OutT],
            *,
            state: StateT,
            deps: DepsT,
        ) -> GraphRunResult[OutT]:
            ctx = GraphRunContext(state=state, deps=deps)
            current: Any = start_node
            steps = 0
            while not isinstance(current, End):
                steps += 1
                if steps > 16:
                    raise RuntimeError("Workflow exceeded maximum node transitions.")
                current = await current.run(ctx)
            return GraphRunResult(output=current.data)


def validate_config_path(raw: object) -> Path:
    if not isinstance(raw, str):
        raise ValueError("KNOLO_MCP_CONFIG must be a string path.")
    if not raw or raw.strip() != raw:
        raise ValueError("KNOLO_MCP_CONFIG must be non-empty without outer whitespace.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in raw):
        raise ValueError("KNOLO_MCP_CONFIG must not contain control characters.")
    if os.name == "nt":
        # Reject single-leading-slash POSIX-like paths without drive or UNC host on Windows.
        is_drive = len(raw) >= 3 and raw[0].isalpha() and raw[1] == ":" and raw[2] in ("\\", "/")
        is_unc = raw.startswith("\\\\") and len(raw.split("\\")) >= 4
        if not (is_drive or is_unc):
            raise ValueError("KNOLO_MCP_CONFIG must be an absolute Windows path.")
    elif not raw.startswith("/"):
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute POSIX path.")
    return Path(raw)


def validate_query(raw: object) -> str:
    if not isinstance(raw, str) or not raw.strip() or "\x00" in raw:
        raise ValueError("query must be a non-empty string without NUL bytes.")
    return raw.strip()


def validate_limit(value: object) -> int:
    if isinstance(value, bool):
        raise ValueError("limit must be a positive integer, not bool.")
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value) or math.copysign(1.0, value) < 0:
            raise ValueError("limit must be a positive integer.")
        raise ValueError("limit must be an integer, not float.")
    if not isinstance(value, int) or value < 1 or value > 50:
        raise ValueError("limit must be an integer between 1 and 50.")
    return value


def mcp_server_params(config_path: Path) -> StdioServerParameters:
    command = os.environ.get("KNOLO_MCP_COMMAND", "npx")
    raw_args = os.environ.get("KNOLO_MCP_ARGS")
    if raw_args is None:
        args = ["-y", PUBLISHED_PACKAGE]
    else:
        parsed = json.loads(raw_args)
        if not isinstance(parsed, list) or not all(isinstance(x, str) for x in parsed):
            raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
        args = list(parsed)
    return StdioServerParameters(
        command=command,
        args=[*args, "--config", str(config_path)],
    )


def _extract_payload(call_result: Any) -> dict[str, Any]:
    if getattr(call_result, "isError", False) or getattr(call_result, "is_error", False):
        content = getattr(call_result, "content", []) or []
        text = " ".join(getattr(item, "text", "") for item in content).strip()
        raise RuntimeError(text or "MCP tool returned an error")
    structured = getattr(call_result, "structuredContent", None)
    if not isinstance(structured, dict):
        structured = getattr(call_result, "structured_content", None)
    if isinstance(structured, dict):
        return structured
    content = getattr(call_result, "content", []) or []
    parts = [getattr(item, "text", "") for item in content if getattr(item, "text", "")]
    if not parts:
        raise RuntimeError("MCP tool returned empty payload")
    parsed = json.loads("\n".join(parts))
    if not isinstance(parsed, dict):
        raise RuntimeError("MCP tool payload was not a JSON object")
    return parsed


@dataclass
class WorkflowState:
    query: str
    limit: int = 3
    image_id: str | None = None
    state_root: str | None = None
    object_id: str | None = None
    receipt_id: str | None = None
    excerpt: str | None = None
    passage: str | None = None
    tools: list[str] = field(default_factory=list)


@dataclass
class WorkflowDeps:
    session: ClientSession
    audit_dir: Path


@dataclass
class RetrievalWorkflowResult:
    tools: list[str]
    image_id: str
    state_root: str
    object_id: str
    receipt_id: str
    excerpt: str
    passage: str
    receipt_disclaimer: str
    using_pydantic_graph: bool
    model_called: bool = False


@dataclass
class VerifyImageNode(BaseNode[WorkflowState, WorkflowDeps, RetrievalWorkflowResult]):
    async def run(
        self, ctx: GraphRunContext[WorkflowState, WorkflowDeps]
    ) -> SearchKnowledgeNode:
        listed = await ctx.deps.session.list_tools()
        names = sorted(tool.name for tool in listed.tools)
        if names != EXPECTED_TOOLS:
            raise RuntimeError(f"Unexpected MCP tools: {names!r}")
        for graph_tool in GRAPH_TOOLS:
            if graph_tool in names:
                raise RuntimeError(f"Unexpected graph tool exposed: {graph_tool}")
        ctx.state.tools = names

        status_body = _extract_payload(
            await ctx.deps.session.call_tool("knolo_status", {})
        )
        mounts = status_body.get("mounts")
        if not isinstance(mounts, list) or not mounts:
            raise RuntimeError("knolo_status returned no mounted images")
        image_id = mounts[0].get("imageId")
        if not isinstance(image_id, str) or not image_id:
            raise RuntimeError("knolo_status mount missing imageId")

        verify_body = _extract_payload(
            await ctx.deps.session.call_tool("knolo_verify", {"imageId": image_id})
        )
        results = verify_body.get("results")
        if not isinstance(results, list) or not results or results[0].get("valid") is not True:
            raise RuntimeError(f"knolo_verify failed: {verify_body!r}")
        state_root = results[0].get("stateRoot")
        if not isinstance(state_root, str) or not _STATE_ROOT_RE.match(state_root):
            raise RuntimeError(f"Invalid stateRoot from knolo_verify: {state_root!r}")

        ctx.state.image_id = image_id
        ctx.state.state_root = state_root
        return SearchKnowledgeNode()


@dataclass
class SearchKnowledgeNode(BaseNode[WorkflowState, WorkflowDeps, RetrievalWorkflowResult]):
    async def run(
        self, ctx: GraphRunContext[WorkflowState, WorkflowDeps]
    ) -> FetchPassageNode:
        assert ctx.state.image_id is not None
        search_body = _extract_payload(
            await ctx.deps.session.call_tool(
                "knolo_search",
                {
                    "imageIds": [ctx.state.image_id],
                    "query": ctx.state.query,
                    "limit": ctx.state.limit,
                },
            )
        )
        hits = search_body.get("hits")
        receipts = search_body.get("receipts")
        if not isinstance(hits, list) or not hits:
            raise RuntimeError("knolo_search returned no hits")
        if not isinstance(receipts, list) or not receipts:
            raise RuntimeError("knolo_search returned no receipts")

        hit = hits[0]
        receipt = receipts[0]
        object_id = hit.get("objectId")
        receipt_id = receipt.get("receiptId")
        excerpt = hit.get("excerpt")
        if not isinstance(object_id, str) or not object_id:
            raise RuntimeError("Hit missing objectId")
        if not isinstance(receipt_id, str) or not _RECEIPT_ID_RE.match(receipt_id):
            raise RuntimeError(f"Invalid receiptId: {receipt_id!r}")
        if hit.get("stateRoot") != ctx.state.state_root:
            raise RuntimeError("Hit stateRoot mismatched verified stateRoot")

        receipt_path = ctx.deps.audit_dir / f"{receipt_id}.json"
        receipt_doc = json.loads(receipt_path.read_text(encoding="utf-8", errors="strict"))
        if receipt_doc.get("version") != "openclaw-knolo-query-v1":
            raise RuntimeError(f"Unexpected receipt version: {receipt_doc.get('version')!r}")

        ctx.state.object_id = object_id
        ctx.state.receipt_id = receipt_id
        ctx.state.excerpt = str(excerpt or "")
        return FetchPassageNode()


@dataclass
class FetchPassageNode(BaseNode[WorkflowState, WorkflowDeps, RetrievalWorkflowResult]):
    async def run(
        self, ctx: GraphRunContext[WorkflowState, WorkflowDeps]
    ) -> End[RetrievalWorkflowResult]:
        assert ctx.state.image_id is not None
        assert ctx.state.object_id is not None
        assert ctx.state.state_root is not None
        assert ctx.state.receipt_id is not None

        get_body = _extract_payload(
            await ctx.deps.session.call_tool(
                "knolo_get",
                {
                    "imageId": ctx.state.image_id,
                    "objectId": ctx.state.object_id,
                    "stateRoot": ctx.state.state_root,
                },
            )
        )
        passage = str(get_body.get("text") or get_body.get("content") or "")
        if not passage:
            raise RuntimeError("knolo_get returned empty passage")
        ctx.state.passage = passage
        return End(
            RetrievalWorkflowResult(
                tools=list(ctx.state.tools),
                image_id=ctx.state.image_id,
                state_root=ctx.state.state_root,
                object_id=ctx.state.object_id,
                receipt_id=ctx.state.receipt_id,
                excerpt=ctx.state.excerpt or "",
                passage=passage,
                receipt_disclaimer=RECEIPT_DISCLAIMER,
                using_pydantic_graph=USING_PYDANTIC_GRAPH,
                model_called=False,
            )
        )


RETRIEVAL_GRAPH = Graph(
    nodes=(VerifyImageNode, SearchKnowledgeNode, FetchPassageNode)
)


async def run_verified_retrieval(
    config_path: Path, query: str, limit: int = 3
) -> RetrievalWorkflowResult:
    validated_config = validate_config_path(str(config_path))
    clean_query = validate_query(query)
    clean_limit = validate_limit(limit)
    cfg = json.loads(validated_config.read_text(encoding="utf-8", errors="strict"))
    audit_dir = Path(cfg["auditDir"])
    params = mcp_server_params(validated_config)

    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            result = await RETRIEVAL_GRAPH.run(
                VerifyImageNode(),
                state=WorkflowState(query=clean_query, limit=clean_limit),
                deps=WorkflowDeps(session=session, audit_dir=audit_dir),
            )
            return result.output
