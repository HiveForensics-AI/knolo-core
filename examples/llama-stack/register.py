"""Register the local Knolo SSE bridge as a Llama Stack MCP toolgroup."""

from __future__ import annotations

import os
from urllib.parse import urlparse


def registration_args(endpoint: str) -> dict[str, object]:
    parsed = urlparse(endpoint)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("KNOLO_MCP_SSE_URL must be an absolute HTTP(S) URL")
    return {
        "toolgroup_id": "mcp::knolo",
        "provider_id": "model-context-protocol",
        "mcp_endpoint": {"uri": endpoint},
    }


def main() -> int:
    from llama_stack_client import LlamaStackClient

    base_url = os.environ.get("LLAMA_STACK_BASE_URL", "http://127.0.0.1:8321")
    endpoint = os.environ.get("KNOLO_MCP_SSE_URL", "http://127.0.0.1:8002/sse")
    args = registration_args(endpoint)
    client = LlamaStackClient(base_url=base_url, timeout=30.0)
    client.toolgroups.register(**args)
    print(f"Registered {args['toolgroup_id']} -> {endpoint}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
