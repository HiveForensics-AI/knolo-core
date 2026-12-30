"""Host-native smoke for the Knolo MCP server inside a Nous Hermes Agent checkout.

Runs Hermes' own MCP client. The script writes ``mcp_servers.knolo`` into a
fresh, empty Hermes home, calls ``tools.mcp.manager.discover_mcp_tools`` to
spawn the pinned ``knolo-mcp`` stdio server, then dispatches the read-only
Knolo tools through ``tools.registry.registry`` under Hermes' registered names
(``mcp__knolo__<tool>``):

  knolo_status, knolo_search, knolo_get, knolo_verify

It then runs the official CLI receipt flow on the receipt that
``knolo_search`` wrote: ``knolo receipt export``, ``knolo receipt verify
--pack``, and ``knolo receipt cite --pack``. No LLM is called.

Usage, from the repository root after building @knolo/core and @knolo/mcp and
running ``node examples/hermes-agent/prepare.mjs``:

    KNOLO_NODE=/absolute/path/to/node \\
    HERMES_HOME=/path/to/empty/disposable/hermes-home \\
    PYTHONPATH=/path/to/official-hermes \\
    python examples/hermes-agent/hermes_smoke.py --revision v1

HERMES_HOME must be an existing empty directory. The script refuses a
non-empty directory and ~/.hermes. It writes only into a fresh directory it
creates under HERMES_HOME, and it never deletes or overwrites caller paths.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent
PINS = json.loads((HERE / "pins.json").read_text())

EXPECTED = {
    "v1": {"marker": "revision 1", "code": "KL-AMBER-7", "other": "KL-OPAL-42"},
    "v2": {"marker": "revision 2", "code": "KL-OPAL-42", "other": "KL-AMBER-7"},
}
QUERY = "factory reset code for the Harbor Lamp"
SERVER = "knolo"


def fail(message: str) -> None:
    print(f"FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def check(condition: bool, message: str) -> None:
    if not condition:
        fail(message)
    print(f"ok: {message}")


def require_fresh_home() -> Path:
    raw = os.environ.get("HERMES_HOME", "").strip()
    if not raw:
        fail("set HERMES_HOME to an empty disposable directory")
    home = Path(raw).expanduser().resolve()
    if home == (Path.home() / ".hermes").resolve():
        fail("HERMES_HOME points at the real ~/.hermes profile")
    if not home.is_dir():
        fail(f"HERMES_HOME must be an existing empty directory: {home}")
    if any(home.iterdir()):
        fail("HERMES_HOME is not empty; pass a fresh empty directory")
    return home


def require_node() -> str:
    node = os.environ.get("KNOLO_NODE", "").strip()
    if not os.path.isabs(node):
        fail("set KNOLO_NODE to an absolute path to a Node 20+ binary")
    return node


def write_knolo_config(run_dir: Path, revision: str) -> Path:
    audit_dir = run_dir / "audit"
    audit_dir.mkdir()
    config = {
        "agentId": "hermes",
        "auditDir": str(audit_dir),
        "mounts": [
            {
                "id": "harbor-lamp",
                "path": str(HERE / f"{revision}.v5"),
                "sha256": PINS[revision]["sha256"],
                "stateRoot": PINS[revision]["stateRoot"],
                "policyPath": str(HERE / "policy.json"),
                "agents": ["hermes"],
                "principal": "mcp:reader",
            }
        ],
    }
    path = run_dir / "knolo-mcp.json"
    path.write_text(json.dumps(config, indent=2) + "\n")
    return path


def write_hermes_config(hermes_home: Path, knolo_config: Path, node: str) -> None:
    """Create config.yaml in the empty home. An existing config is never overwritten."""
    config_file = hermes_home / "config.yaml"
    if config_file.exists():
        fail("refusing to overwrite an existing config.yaml")
    server_bin = REPO_ROOT / "packages/mcp/bin/knolo-mcp.mjs"
    config_file.write_text(
        "mcp_servers:\n"
        f"  {SERVER}:\n"
        f"    command: {json.dumps(node)}\n"
        "    args:\n"
        f"      - {json.dumps(str(server_bin))}\n"
        "      - --config\n"
        f"      - {json.dumps(str(knolo_config))}\n"
        "    timeout: 60\n"
    )


def knolo_cli(node: str, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [node, str(REPO_ROOT / "packages/cli/bin/knolo.mjs"), *args],
        capture_output=True,
        text=True,
        cwd=REPO_ROOT,
    )


def unwrap_dispatch(raw: str) -> str:
    """Return the Knolo tool text from a Hermes dispatch result.

    Hermes wraps the MCP result as ``{"result": "<tool JSON string>"}``. An
    ``error`` key at this level fails the smoke.
    """
    outer = json.loads(raw)
    if not isinstance(outer, dict):
        fail(f"unexpected dispatch shape: {raw[:200]}")
    if "error" in outer:
        fail(f"Hermes dispatch returned an error: {str(outer)[:300]}")
    inner = outer.get("result")
    if not isinstance(inner, str):
        fail(f"dispatch result is not a string: {str(outer)[:200]}")
    return inner


def run_revision(revision: str, hermes_home: Path, node: str) -> dict:
    from tools import registry as registry_module
    from tools.mcp import manager
    from tools.mcp.schema import mcp_prefixed_tool_name

    expected = EXPECTED[revision]
    registry = registry_module.registry
    run_dir = Path(tempfile.mkdtemp(prefix=f"knolo-{revision}-", dir=hermes_home))
    knolo_config = write_knolo_config(run_dir, revision)
    write_hermes_config(hermes_home, knolo_config, node)

    tool = {
        name: mcp_prefixed_tool_name(SERVER, name)
        for name in ("knolo_status", "knolo_search", "knolo_get", "knolo_verify")
    }
    discovered = manager.discover_mcp_tools()
    registered = set(registry.get_all_tool_names())
    for name, full in tool.items():
        check(full in registered, f"Hermes registered {full} ({name})")
    check(len(discovered) >= 4, f"discover_mcp_tools returned {len(discovered)} tools")

    status = unwrap_dispatch(registry.dispatch(tool["knolo_status"], {}))
    check(
        f"sha256-{PINS[revision]['stateRoot'][len('sha256-'):]}" in status,
        f"{revision} knolo_status reports the pinned stateRoot",
    )

    search = unwrap_dispatch(
        registry.dispatch(tool["knolo_search"], {"query": QUERY, "limit": 3})
    )
    check(expected["code"] in search, f"{revision} knolo_search returns {expected['code']}")
    check(expected["other"] not in search, f"{revision} knolo_search omits the other revision code")
    check(expected["marker"] in search, f"{revision} search result carries the '{expected['marker']}' marker")

    object_ids = re.findall(r'objectId\\?"\s*:\s*\\?"([^"\\]+)', search)
    check(bool(object_ids), "search result exposes an objectId")
    object_id = object_ids[0]
    check(PINS[revision]["stateRoot"] in search, f"{revision} search result is bound to the pinned stateRoot")

    got = unwrap_dispatch(
        registry.dispatch(
            tool["knolo_get"],
            {
                "imageId": "harbor-lamp",
                "objectId": object_id,
                "stateRoot": PINS[revision]["stateRoot"],
            },
        )
    )
    check(expected["code"] in got, f"{revision} knolo_get returns the selected object")

    verify = unwrap_dispatch(registry.dispatch(tool["knolo_verify"], {}))
    check(PINS[revision]["stateRoot"] in verify, f"{revision} knolo_verify reports the pinned stateRoot")

    audit = run_dir / "audit"
    receipts = sorted(audit.glob("qr_*"))
    check(bool(receipts), "knolo_search wrote a receipt into the run audit directory")
    receipt_id = receipts[-1].stem
    policy = HERE / "policy.json"
    pack = HERE / f"{revision}.v5"
    bundle = run_dir / "receipt.bundle.json"
    cite_out = run_dir / "answer.cite.json"

    export = knolo_cli(
        node, "receipt", "export", receipt_id,
        "--audit-dir", str(audit), "--policy", str(policy), "--out", str(bundle),
    )
    check(export.returncode == 0 and bundle.exists(), f"official receipt export wrote a bundle: {export.stderr.strip()[:200]}")

    verify_cli = knolo_cli(node, "receipt", "verify", str(bundle), "--pack", str(pack))
    check(verify_cli.returncode == 0, f"official receipt verify --pack accepted the {revision} pack: {verify_cli.stderr.strip()[:200]}")
    other_pack = HERE / f"{'v2' if revision == 'v1' else 'v1'}.v5"
    wrong_pin = knolo_cli(node, "receipt", "verify", str(bundle), "--pack", str(other_pack))
    check(wrong_pin.returncode != 0, "receipt verify fails closed against the other revision's pack")

    cite = knolo_cli(node, "receipt", "cite", str(bundle), "--pack", str(pack), "--out", str(cite_out))
    check(cite.returncode == 0 and cite_out.exists(), f"official receipt cite --pack wrote a citation: {cite.stderr.strip()[:200]}")
    cite_text = cite_out.read_text()
    cite_obj = json.loads(cite_text)
    check(
        PINS[revision]["stateRoot"] in cite_text and PINS[revision]["sha256"] in cite_text,
        f"citation names the {revision} pack sha256 and stateRoot",
    )
    return {
        "revision": revision,
        "tools": sorted(tool.values()),
        "receipt": receipt_id,
        "citation_schema": cite_obj.get("schema") or cite_obj.get("type"),
        "verify_stdout": verify_cli.stdout.strip()[:400],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--revision", choices=sorted(EXPECTED), default="v1")
    args = parser.parse_args()
    hermes_home = require_fresh_home()
    node = require_node()
    os.environ["HERMES_HOME"] = str(hermes_home)
    result = run_revision(args.revision, hermes_home, node)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
