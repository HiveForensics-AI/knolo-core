# OpenAI Agents SDK

The OpenAI Agents SDK can call the published Knolo MCP server over stdio. The TypeScript example is [`examples/openai_agents_js`](../../examples/openai_agents_js/README.md). The Python example is [`examples/openai_agents_python`](../../examples/openai_agents_python/README.md). Knolo does not call a model and does not read an API key. `run()` belongs to the host.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. The offline smokes list the four tools and run one search for `enterprise refunds` against a fixture image. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smokes do not call a model. The Python smoke also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## TypeScript

Node.js 22 or newer, `@openai/agents` 0.21.0, and `zod` 4.6.7:

```bash
npm ci --prefix examples/openai_agents_js
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.6`. The smoke runs on Node 22 because it uses `node --experimental-strip-types`. The rest of CI stays on Node 20.

## Native tools

`@knolo/openai-agents` wraps `@knolo/tools` with the Agents SDK `tool()` helper. `@knolo/openai-agents@0.1.3` is on npm. It depends on `@knolo/core` `^6.2.3` and `@knolo/tools` `^0.2.2`. `@knolo/openai-agents@0.1.0` does not include the KITE host tools. The peer dependency is `@openai/agents` `^0.21.0`. The package asks for Node.js 22 or newer. Knolo does not call a model.

```js
import { Agent } from '@openai/agents';
import { knoloTools } from '@knolo/openai-agents';

const tools = await knoloTools(config);
const agent = new Agent({
  name: 'Knowledge reader',
  instructions: 'Answer from knolo_search hits only.',
  tools: Object.values(tools),
});
```

`knoloTools` returns an object with one entry per tool name. `Agent` takes an array, so pass `Object.values(tools)`. A run with the object itself fails with `this.tools is not iterable`.

`knoloTools` accepts the same object as `knolo-mcp.json`. Paths are absolute. A bad image pin, graph pin, or policy root throws before any tool is returned. `loadKnoloOpenAIAgentsConfigFile(path)` reads an absolute config file.

Without a `kar` block the tools are `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also adds `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Caller identity is `agentId` in the config, default `mcp`. Tool arguments cannot set it.

Search, get, verify, and status use a strict Zod schema. Optional arguments may arrive as JSON `null`. The tools treat `null` the same as an omitted field. A KAR plan and a Cortex answer are open objects. The Agents SDK strict schema rejects that shape, so those three tools keep the object and turn strict mode off.

A closed failure is visible to the model as `CODE: text`, including `ACCESS_DENIED` and `AUDIT_UNAVAILABLE`. `SATISFIED` from `knolo_kar_evaluate` means evidence requirements were met. It does not mean a claim is proven.

The native package does not start a server and does not open a port. The MCP example above remains the subprocess path.

## Python

Python 3.12 and `openai-agents` 0.26.0:

```bash
python -m pip install -r examples/openai_agents_python/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.6`. The smoke runs on Python 3.12. The Node half of that job stays on Node 20.

```python
from agents.mcp import MCPServerStdio

server = MCPServerStdio(
    name="Knolo",
    params={
        "command": "npx",
        "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"],
    },
    client_session_timeout_seconds=60,
)
```

Enter the server with `async with server` before `list_tools()` or `call_tool()`. The config path is absolute. The smoke calls those methods. It does not construct an `Agent` and it does not call `Runner.run`.

This repository does not publish a Python native-tools package. The Python example talks to the MCP server directly. PyPI `knolo` 5.5.1 has no KAR. This tree's `knolo` package is 5.6.0. It evaluates public KAR V5 and replays a KITE certificate.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
