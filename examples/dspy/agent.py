"""Optional DSPy ReAct agent wired to @knolo/mcp over stdio.

The host owns the model and credentials. Importing this module does not connect
to @knolo/mcp and does not call any language model.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import dspy
from mcp import ClientSession
from mcp.client.stdio import stdio_client

import server


class KnoloGroundedAnswer(dspy.Signature):
    """Answer a question using Knolo search and verification tools."""

    question: str = dspy.InputField(
        desc="Question to answer from the pinned Knolo Knowledge Image."
    )
    answer: str = dspy.OutputField(
        desc="Concise answer grounded strictly in returned Knolo excerpts."
    )
    receipt_id: str = dspy.OutputField(
        desc="The qr_ receipt id returned by knolo_search."
    )


async def run_react_query(
    config: Path,
    question: str,
    *,
    allowed_tools: Iterable[str] | None = None,
    max_iters: int = 5,
) -> dict[str, Any]:
    """Run a DSPy ReAct agent over a stdio @knolo/mcp session and close cleanly."""
    params = server.server_parameters(config)
    async with stdio_client(params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            listed = await session.list_tools()
            dspy_tools = server.wrap_mcp_tools(
                session,
                listed.tools,
                allowed_tools=allowed_tools,
            )
            if not dspy_tools:
                raise RuntimeError("No Knolo MCP tools matched allowed_tools.")
            react = dspy.ReAct(
                KnoloGroundedAnswer,
                tools=dspy_tools,
                max_iters=max_iters,
            )
            prediction = await react.acall(question=question)
            return {
                "question": question,
                "answer": getattr(prediction, "answer", ""),
                "receiptId": getattr(prediction, "receipt_id", ""),
                "tools": sorted(tool.name for tool in dspy_tools),
            }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run a DSPy ReAct agent backed by @knolo/mcp over stdio."
    )
    parser.add_argument(
        "--question",
        default="What is the enterprise refund window? Verify the mounted image.",
        help="Question to ask the ReAct agent.",
    )
    parser.add_argument(
        "--narrow",
        action="store_true",
        help="Expose only knolo_search and knolo_get instead of all four tools.",
    )
    args = parser.parse_args()

    config = server.mcp_config_path()
    if config is None:
        raise SystemExit(
            "Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path."
        )
    model_name = os.environ.get("DSPY_MODEL", "").strip()
    if not model_name:
        raise SystemExit(
            "Set DSPY_MODEL (for example openai/gpt-4o-mini) and your provider "
            "API key to run the live ReAct example. For offline verification "
            "without a model, run examples/dspy/smoke.py."
        )

    dspy.configure(lm=dspy.LM(model_name))
    allowed = server.NARROW_TOOLS if args.narrow else None
    result = asyncio.run(
        run_react_query(config, args.question, allowed_tools=allowed)
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
