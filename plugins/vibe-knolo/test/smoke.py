"""Optional host smoke for mistral-vibe 3.2.3. No model or credentials."""

import asyncio
import json
import os
import subprocess
import tempfile
from contextlib import AsyncExitStack
from pathlib import Path

PLUGIN = Path(__file__).resolve().parents[1]
ROOT = PLUGIN.parents[1]


def node(*args: str | Path) -> str:
    return subprocess.check_output(
        ["node", *args], cwd=ROOT, encoding="utf-8", timeout=30
    ).strip()


async def smoke(work: Path) -> None:
    os.environ["VIBE_HOME"] = str(work / "vibe")
    os.environ["VIBE_ENABLE_TELEMETRY"] = "false"
    from vibe.core.config.models import MCPStdio
    from vibe.core.plugins import PluginResolver
    from vibe.core.tools.mcp.tools import build_stdio_params, enter_stdio_session

    plugin = PluginResolver(
        plugin_dirs=[PLUGIN], data_root_base=work / "data", apply_switches=False
    ).resolve()
    if plugin.issues or not plugin.skills["knolo:cite"].user_invocable:
        raise RuntimeError(f"Vibe could not load /knolo:cite: {plugin.issues}")
    (definition,) = plugin.mcp_servers
    server = definition.server
    if not isinstance(server, MCPStdio) or server.argv()[:4] != [
        "npx",
        "-y",
        "@knolo/mcp@0.2.4",
        "--config",
    ]:
        raise RuntimeError("Vibe did not load the pinned stdio server")
    config = node("examples/google_adk_python/prepare-fixture.mjs", work)
    # Use the workspace binary in place of npx. Retain Vibe's cwd, env and flag.
    params = build_stdio_params(
        ["node", str(ROOT / "packages/mcp/bin/knolo-mcp.mjs"), server.args[2], config],
        cwd=server.cwd,
        env=server.env,
    )
    async with AsyncExitStack() as stack:
        session = await enter_stdio_session(stack, params, init_timeout=30)

        async def call(name: str, args: dict) -> dict:
            result = await session.call_tool(name, args)
            if result.is_error or not result.structured_content:
                raise RuntimeError(f"Vibe call failed: {name}")
            return result.structured_content

        (mount,) = (await call("knolo_status", {}))["mounts"]
        image = mount["imageId"]
        (pin,) = (await call("knolo_verify", {"imageId": image}))["results"]
        if mount["status"] != "ready" or not pin["valid"]:
            raise RuntimeError("Invalid policy image")
        result = await call(
            "knolo_search", {"imageIds": [image], "query": "monthly plans"}
        )
        (hit,) = result["hits"]
        page = await call(
            "knolo_get",
            {key: hit[key] for key in ("imageId", "objectId", "stateRoot")},
        )
        if page["content"] != "Monthly plans are available within 14 days.":
            raise RuntimeError("Unexpected policy passage")

    bundle = work / "monthly.json"
    cli = ROOT / "packages/cli/bin/knolo.mjs"
    pair = (bundle, "--pack", work / "support.v5")
    node(
        cli,
        "receipt",
        "export",
        hit["receiptId"],
        "--config",
        config,
        "--redact",
        "--out",
        bundle,
    )
    check = json.loads(node(cli, "receipt", "verify", *pair))
    if not check["ok"] or check["decision"] != "allow":
        raise RuntimeError("Receipt verification failed")
    match = json.loads(
        node(
            PLUGIN / "skills/cite/scripts/check-hit.mjs",
            bundle,
            hit["receiptId"],
            hit["imageId"],
            hit["objectId"],
            hit["stateRoot"],
        )
    )
    cite = json.loads(node(cli, "receipt", "cite", *pair))
    if cite != {"version": "knolo-verified-answer-v1", **match}:
        raise RuntimeError("Citation changed after the hit check")
    print(
        json.dumps(
            {
                "skill": "knolo:cite",
                "objectId": hit["objectId"],
                "citation": cite["version"],
            }
        )
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="knolo-vibe-") as directory:
        asyncio.run(smoke(Path(directory)))
