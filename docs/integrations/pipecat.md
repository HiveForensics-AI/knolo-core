# Pipecat

A Pipecat voice agent can answer from a pinned Knowledge Image through the published Knolo MCP server over stdio. The Python example is [`examples/pipecat`](../../examples/pipecat/README.md). Knolo does not call a model and does not read an API key. The transport, the speech services, and the model belong to the host.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. The example offers the model only `knolo_search`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## The answer and its evidence

A listener cannot see a citation. The example splits each search result:

- The model reads the excerpts. It does not read an id, so the voice does not speak one.
- The client receives the image id, object id, state root, and receipt id in an RTVI `server-message`, just before the answer text and its audio.

The client receives nothing when the search finds nothing, when the receipt cannot be written (`AUDIT_UNAVAILABLE`), or when the image or its config no longer matches the pin (`IMAGE_INVALID`). The model then reads `"evidence": "none"` and the reason. With a wrong pin at the start, the server exits before MCP starts and the agent does not start.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. A receipt is an integrity check. It does not mean a claim is proven. The message says which objects the model was given. It does not say that the spoken sentence follows from them. [Portable receipt bundle](../guides/receipt-bundle.md) shows how to export the receipt and check it on another machine.

## Python

Python 3.11 or newer, `pipecat-ai[mcp]` 1.19.0, and `mcp` 2.4.0:

```bash
python -m pip install -r examples/pipecat/requirements.txt
```

The example uses Pipecat's `MCPClient` with its tool filter, fixed arguments, and output filter. `KnoloEvidence` is an LLM extension. Pipecat has LLM extensions since 1.17.0.

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.6`. The smoke runs on Python 3.12. The Node half of that job stays on Node 20.

The smoke drives a Pipecat pipeline with a scripted LLM service and a silent voice. It does not call a model, use an audio device, or open a port. It covers a pipeline of speech-to-text, LLM, and text-to-speech. Speech-to-speech services are not covered.

This repository does not publish a Pipecat package. Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
