"""Run the lab's stdio and tool faults through the Python MCP client.

Usage: python python/observe.py [--write]

Needs Python 3.11 or newer, `pip install -r python/requirements.txt`, and
Node.js for the fixture server. It makes no network request.
"""

import asyncio
import json
import logging
import sys
from importlib.metadata import version
from pathlib import Path

from mcp import Client, StdioServerParameters

ROOT = Path(__file__).resolve().parent.parent
FIXTURE = str(ROOT / "lab" / "fixture-server.mjs")
RECORD = ROOT / "proof" / "observations.python.json"
HANG_SECONDS = 2


def describe(error: BaseException) -> dict:
    while isinstance(error, BaseExceptionGroup):
        error = error.exceptions[0]
    seen = {"error": type(error).__name__, "message": str(error)}
    code = getattr(getattr(error, "error", None), "code", None)
    return seen if code is None else {**seen, "code": code}


async def connect(mode="healthy", command="node", args=None, call=None, era="auto", **options):
    options.setdefault("read_timeout_seconds", 20)
    server = StdioServerParameters(
        command=command, args=[FIXTURE, mode] if args is None else args
    )
    try:
        async with Client(server, mode=era, **options) as client:
            if call is None:
                return {"connected": client.protocol_version}
            name, arguments, limit = call
            try:
                result = await client.call_tool(
                    name, arguments, read_timeout_seconds=limit
                )
            except Exception as error:
                return describe(error)
            return {"is_error": result.is_error, "text": result.content[0].text}
    except Exception as error:
        return describe(error)


CASES = {
    "launch-command-missing": dict(command="mcp-lab-no-such-command", args=[]),
    "launch-exits-early": dict(mode="exit-early"),
    "stdio-healthy": dict(),
    "stdio-stdout-line": dict(mode="stdout-line"),
    "stdio-stdout-fragment": dict(mode="stdout-fragment"),
    "stdio-pretty-json": dict(mode="pretty-json", read_timeout_seconds=HANG_SECONDS),
    "stdio-silent": dict(mode="silent", read_timeout_seconds=HANG_SECONDS),
    "era-default-client-modern-server": dict(mode="modern-only"),
    "era-default-client-legacy-server": dict(mode="legacy-only"),
    "era-legacy-client-modern-server": dict(mode="modern-only", era="legacy"),
    "tool-unknown": dict(call=("no_such_tool", {}, 20)),
    "tool-invalid-arguments": dict(call=("echo", {"text": 5}, 20)),
    "tool-handler-throws": dict(call=("fail", {}, 20)),
    "tool-timeout": dict(call=("hang", {}, 0.5)),
}


async def main() -> int:
    # The SDK logs each unreadable stdout line. The result is what matters here.
    logging.disable(logging.CRITICAL)
    results = await asyncio.gather(*(connect(**options) for options in CASES.values()))
    observed = dict(zip(CASES, results))
    if "--write" in sys.argv[1:]:
        record = {"recordedWith": {"mcp": version("mcp")}, "observations": observed}
        RECORD.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        print(f"Recorded {len(observed)} cases.")
        return 0
    expected = json.loads(RECORD.read_text(encoding="utf-8"))["observations"]
    changed = [name for name in CASES if observed[name] != expected.get(name)]
    for name in CASES:
        print("CHANGED" if name in changed else "same   ", name)
        if name in changed:
            print(json.dumps(observed[name], indent=2))
    return 1 if changed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
