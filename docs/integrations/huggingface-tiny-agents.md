# Knolo with Hugging Face Tiny Agents

Use one trusted stdio server with distinct mount IDs for different editions. The [Python Agent](https://github.com/huggingface/huggingface_hub/blob/v2.7.0/src/huggingface_hub/inference/_mcp/agent.py#L36-L55) registers tools when you await `load_tools()`. Its [registry](https://github.com/huggingface/huggingface_hub/blob/v2.7.0/src/huggingface_hub/inference/_mcp/mcp_client.py#L221-L246) filters by `allowed_tools` and skips later registrations of the same name. Two servers can therefore leave the host with one apparently complete tool set split across two different sessions.

The [offline example](../../examples/huggingface-tiny-agents/README.md) uses the four read-only [Knolo tools](../../packages/mcp/README.md). The Python SDK is experimental. The example pins the version and tests the same [session dispatch](https://github.com/huggingface/huggingface_hub/blob/v2.7.0/src/huggingface_hub/inference/_mcp/mcp_client.py#L386-L389) used by the host. It does not call `Agent.run()` or evaluate model behavior.

## Select a rule

1. Pass the approved mount ID, SHA-256 and state root from your local configuration to [`read_rule`](../../examples/huggingface-tiny-agents/pinned.py). Keep the expected pin independent of server discovery.
2. Require the four tool names to resolve to one session. Check the visible root with `knolo_status`, then verify both pins with `knolo_verify`.
3. Scope `knolo_search` to that image. Require one exact rule and its matching receipt. Read the object at the returned root and compare its UTF-8 byte range and text with the hit.
4. Before using the rule, [replay](../../examples/huggingface-tiny-agents/fixture.mjs) its local receipt with `@knolo/tools`. Check the recorded caller, query, mount and returned span. Read the same bytes from the pinned local image.

A valid receipt checks integrity. The operator still chooses the approved edition. The example is for short, single-page rules. It stops on ambiguity instead of falling back to another image.
