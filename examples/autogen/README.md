# autogen

Local-first [AutoGen](https://github.com/microsoft/autogen) / [AG2](https://github.com/ag2ai/ag2) Python integration for searching, reading, and verifying a pinned Knolo V5 Knowledge Image.

The host owns the model. Importing `agent.py` or running `smoke.py` does not call a live LLM, does not require network access, and does not use a vector database or proxy server.

Verification checks the image SHA-256 pin and V5 integrity. A receipt checks integrity. It does not mean a claim is proven.

## Two Local-First Modes

1. **Direct Python runtime (`packages/core-python` / `knolo`):** Zero Node.js dependency at query time. `PinnedKnoloRuntime` verifies the image SHA-256 pin and V5 state root fail-closed, then exposes the four standard read-only tools (`knolo_search`, `knolo_get`, `knolo_verify`, `knolo_status`) with deterministic audit receipts.
2. **MCP stdio mode (`@knolo/mcp@0.2.4`):** `build_autogen_mcp_params()` builds `StdioServerParams` for `autogen-ext[mcp]` pointing at `knolo-mcp.json` via `KNOLO_MCP_CONFIG`.

## Run the Offline Smoke Test

From the repository root (no live model call, no Node.js required):

```bash
python3 examples/autogen/smoke.py
python3 -m unittest discover -s examples/autogen -v
```

The smoke test mounts the checked-in V5 conformance fixture (`conformance/v5/knowledge-image-v5.fixture.base64`), verifies its SHA-256 and `stateRoot` pin, invokes `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify`, checks the written audit receipt JSON, and verifies fail-closed rejection for:

- a mismatched SHA-256 pin (`IMAGE_INVALID`),
- tampered V5 image bytes (`InvalidKnowledgeImageError`), and
- an unwritable `auditDir` (`AUDIT_UNAVAILABLE`).

## Use with AutoGen (`autogen-agentchat >= 0.4`)

```python
from pathlib import Path
from agent import ImagePin, PinnedKnoloRuntime, build_autogen_agent

runtime = PinnedKnoloRuntime(
    image_path=Path("/absolute/path/to/pack.knolo"),
    pin=ImagePin(
        sha256="<64-hex-sha256>",
        state_root="sha256-<64-hex-state-root>",
    ),
    audit_dir=Path("/absolute/path/to/knolo-audit"),
)

# Pass your host's AutoGen model_client (e.g., OpenAIChatCompletionClient)
knolo_agent = build_autogen_agent(model_client, runtime)
```

Or connect AutoGen to the published `@knolo/mcp@0.2.4` stdio server using `knolo-mcp.json`:

```python
import os
from autogen_ext.tools.mcp import mcp_server_tools
from agent import build_autogen_mcp_params

os.environ["KNOLO_MCP_CONFIG"] = "/absolute/path/to/knolo-mcp.json"
tools = await mcp_server_tools(build_autogen_mcp_params())
```

## Use with AG2 (`ag2`)

```python
from pathlib import Path
from agent import ImagePin, PinnedKnoloRuntime, build_ag2_agents

runtime = PinnedKnoloRuntime(
    image_path=Path("/absolute/path/to/pack.knolo"),
    pin=ImagePin(sha256="<64-hex-sha256>"),
)
reader, executor = build_ag2_agents(llm_config={"config_list": [...]}, runtime=runtime)
```

---

## License

Apache-2.0
