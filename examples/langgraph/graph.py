"""A deterministic LangGraph over the Knolo MCP tools. No model call.

The graph is two nodes: ``search`` runs ``knolo_search`` and ``verify``
runs ``knolo_verify`` as the final step. A host that does call a model
can put these tools behind its own agent node; that call stays outside
this repository.
"""

from __future__ import annotations

import json
from typing import TypedDict

from langchain_core.tools import BaseTool
from langgraph.graph import END, START, StateGraph


class KnoloState(TypedDict, total=False):
    query: str
    excerpt: str
    objectId: str
    receiptId: str
    stateRoot: str
    verified: bool


def tool_body(result: object) -> dict:
    """Parse an MCP tool result into its JSON body, or fail closed."""
    if isinstance(result, dict) and (
        isinstance(result.get("hits"), list)
        or isinstance(result.get("results"), list)
    ):
        return result
    texts: list[str] = []
    if isinstance(result, str):
        texts.append(result)
    elif isinstance(result, list):
        for block in result:
            if isinstance(block, dict) and isinstance(block.get("text"), str):
                texts.append(block["text"])
            elif isinstance(getattr(block, "text", None), str):
                texts.append(block.text)
    for text in texts:
        if text.startswith("{"):
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
    raise ValueError(f"tool result has no JSON body: {result!r}")


def build_graph(tools: list[BaseTool], pinned_state_roots: set[str]):
    by_name = {tool.name: tool for tool in tools}
    search_tool = by_name["knolo_search"]
    verify_tool = by_name["knolo_verify"]

    async def search(state: KnoloState) -> KnoloState:
        body = tool_body(
            await search_tool.ainvoke({"query": state["query"], "limit": 4})
        )
        hits = body.get("hits")
        receipts = body.get("receipts")
        if not isinstance(hits, list) or not hits:
            raise ValueError(f"hits {hits!r}")
        # Any number of hits is fine, but every hit must come from a
        # pinned image; one unpinned hit fails the whole search.
        for hit in hits:
            if not isinstance(hit, dict):
                raise ValueError(f"hit {hit!r}")
            hit_root = hit.get("stateRoot")
            if hit_root not in pinned_state_roots:
                raise ValueError(f"hit stateRoot {hit_root!r} is not pinned")
        hit = hits[0]
        state_root = hit.get("stateRoot")
        if not isinstance(receipts, list) or not receipts:
            raise ValueError("missing receipt")
        receipt_id = receipts[0].get("receiptId")
        if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
            raise ValueError(f"receiptId {receipt_id!r}")
        return {
            "excerpt": str(hit.get("excerpt", "")),
            "objectId": str(hit.get("objectId", "")),
            "receiptId": receipt_id,
            "stateRoot": state_root,
        }

    async def verify(state: KnoloState) -> KnoloState:
        body = tool_body(await verify_tool.ainvoke({}))
        results = body.get("results")
        if not isinstance(results, list) or not results:
            raise ValueError(f"verify results {results!r}")
        if not all(
            isinstance(row, dict) and row.get("valid") is True for row in results
        ):
            raise ValueError(f"verify did not pass: {results!r}")
        return {"verified": True}

    graph = StateGraph(KnoloState)
    graph.add_node("search", search)
    graph.add_node("verify", verify)
    graph.add_edge(START, "search")
    graph.add_edge("search", "verify")
    graph.add_edge("verify", END)
    return graph.compile()
