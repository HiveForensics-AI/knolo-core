# Python MCP integration

These notes describe version 2 of the official `mcp` package, checked with 2.4.1 on Python 3.11. Version 2 needs Python 3.11 or newer. The version 1 API is different, so check which one a tutorial uses before copying from it.

If `pip install mcp` picks an old release, look at the interpreter first: an older Python can only install a release that still supports it.

Sources: https://pypi.org/project/mcp/ and https://py.sdk.modelcontextprotocol.io/

## Python: connect to a stdio server and list tools

```python
import asyncio
from mcp import Client, StdioServerParameters

server = StdioServerParameters(
    command="node",
    args=["/absolute/server.mjs"],
    env={"MY_SETTING": "value"},
)

async def main():
    async with Client(server, read_timeout_seconds=30) as client:
        print(client.protocol_version)
        print([tool.name for tool in (await client.list_tools()).tools])

asyncio.run(main())
```

Always print the protocol version while debugging. It shows which era the two sides agreed on.

Set `read_timeout_seconds`. Without it a call has no time limit, and a silent server blocks forever.

Source: https://py.sdk.modelcontextprotocol.io/client/

## Python: call a tool and handle both kinds of failure

A tool can fail in two ways, and they need different code.

```python
result = await client.call_tool("knolo_search", {"query": "stdio"})
if result.is_error:
    print("tool reported:", result.content[0].text)
```

A tool that ran and failed returns a result with `is_error=True`. It does not raise. Rejected arguments can arrive this way too.

A protocol failure raises `MCPError`. `ConnectionClosedError` and `RequestTimeoutError` are subclasses of it. An unknown tool name may arrive either way, depending on the server's SDK, so handle both.

Code that only uses `try` and `except` treats a failed tool as a success.

Lab: `tool-handler-throws`, `tool-invalid-arguments`, `tool-unknown`, `tool-timeout`

Source: https://py.sdk.modelcontextprotocol.io/client/

## Python: silent downgrade caused by stdout text

When a server prints text without a trailing newline before its first reply, the text is glued to that reply and the line cannot be parsed. The default Python client treats the unreadable reply to its `server/discover` probe as a legacy server and falls back to `initialize`. The connection then works, but on 2025-11-25 instead of 2026-07-28.

Nothing raises. The only clues are a logged `Failed to parse JSONRPC message from server` and an unexpected `client.protocol_version`.

The TypeScript client fails on the same server with a timeout. A server that works from Python and hangs from Node.js is a strong hint of stray stdout output.

Lab: `stdio-stdout-fragment`

## Python: async mistakes that look like MCP faults

- `asyncio.run()` inside a notebook or a running web framework raises `RuntimeError`, because a loop is already running. Use `await` there.
- Using the client after its `async with` block ends fails, because the block closed the server.
- A blocking call such as `time.sleep()` or a synchronous HTTP request inside an async function stops the loop. Every MCP call then appears slow. Move it to `asyncio.to_thread()`.
- Failures inside a task group arrive as an `ExceptionGroup`. Use `except*`, or inspect `.exceptions`, to see the real error.

## Python: test an integration offline

Test without a model and without a network in two layers.

In process: pass a Python server object to the client, `Client(server_object, raise_exceptions=True)`. No subprocess and no port are involved. This checks tool logic and schemas.

Over the real transport: start the server as a child process and call one tool with fixed arguments. This catches wrong paths, missing variables and stdout pollution, which the in-process test cannot see.

Assert the failure paths as well: an unknown tool, invalid arguments, and a server that exits early.

Source: https://py.sdk.modelcontextprotocol.io/get-started/testing/
