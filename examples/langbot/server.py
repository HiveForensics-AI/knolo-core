"""LangBot Box stdio config helpers and linter for Knolo.

Pure standard library. Importing this module does not contact a LangBot
instance, create a Box session, or spawn a process.

Modeled on LangBot master at commit 31bcd673e77598fb8779bfa2830f78d99c15881f:
- POST /api/v1/mcp/servers body uses name, mode="stdio", enable, extra_args.
- extra_args.command/args run inside Box with cwd="/workspace".
- rewrite_mounted_path maps host paths under box.host_path to mount_path
  ("/workspace"), but paths INSIDE knolo-mcp.json are read by @knolo/mcp
  itself and are NOT rewritten by LangBot.
"""

from __future__ import annotations

import posixpath
from typing import Any

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"
PUBLISHED_COMMAND = "npx"
PUBLISHED_ARGS = ["-y", PUBLISHED_PACKAGE]
SERVER_NAME = "knolo"
PLACEHOLDER_HOST_PATH = "/srv/knolo-pack"
MOUNT_PATH = "/workspace"
CONFIG_CONTAINER_PATH = f"{MOUNT_PATH}/knolo-mcp.json"

# Pins from examples/glama/pins.json in this repository.
GLAMA_SHA256 = "69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558"
GLAMA_STATE_ROOT = "sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e"


def rewrite_mounted_path(path: str, host_path: str | None, mount_path: str = MOUNT_PATH) -> str:
    """Model LangBot rewrite_mounted_path for already-resolved POSIX host paths."""
    if not host_path or not path:
        return path
    nh = posixpath.normpath(host_path)
    np = posixpath.normpath(path)
    if np.startswith(nh + "/"):
        return mount_path + np[len(nh):]
    if np == nh:
        return mount_path
    return path


def build_server_config(host_dir: str = PLACEHOLDER_HOST_PATH) -> dict[str, Any]:
    """LangBot POST/PUT /api/v1/mcp/servers payload for a stdio Knolo server.

    `host_dir` is the host directory mounted into the Box workspace. It should
    contain knolo-mcp.json, demo.v5, policy.json, and a writable audit/ folder.
    """
    config_arg = f"{host_dir.rstrip('/')}/knolo-mcp.json" if host_dir else PLACEHOLDER_HOST_PATH
    return {
        "name": SERVER_NAME,
        "mode": "stdio",
        "enable": True,
        "extra_args": {
            "command": PUBLISHED_COMMAND,
            "args": [*PUBLISHED_ARGS, "--config", config_arg],
            "env": {},
            "box": {
                "image": "node:22-slim",
                "network": "on",
                "host_path": host_dir,
                "host_path_mode": "rw",
                "startup_timeout_sec": 300,
                "memory_mb": 1536,
            },
        },
    }


def published_server_config() -> dict[str, Any]:
    return build_server_config(PLACEHOLDER_HOST_PATH)


def companion_knolo_mcp_config() -> dict[str, Any]:
    """Example knolo-mcp.json to place inside host_dir using CONTAINER paths."""
    return {
        "agentId": "langbot-agent",
        "auditDir": f"{MOUNT_PATH}/audit",
        "mounts": [
            {
                "id": "glama-demo",
                "path": f"{MOUNT_PATH}/demo.v5",
                "sha256": GLAMA_SHA256,
                "stateRoot": GLAMA_STATE_ROOT,
                "policyPath": f"{MOUNT_PATH}/policy.json",
                "agents": ["langbot-agent"],
                "principal": "mcp:reader",
            }
        ],
    }


def resolve_box_process(cfg: dict[str, Any]) -> dict[str, Any]:
    """Return the command/args/cwd shape LangBot passes to Box start process."""
    validate_server_config(cfg)
    extra = cfg["extra_args"]
    box = extra.get("box") or {}
    hp = box.get("host_path")
    cwd = "/workspace" if hp else "/workspace"
    args = [rewrite_mounted_path(a, hp) for a in extra["args"]]
    return {"command": extra["command"], "args": args, "cwd": cwd}


def validate_server_config(cfg: Any) -> None:
    if not isinstance(cfg, dict):
        raise ValueError("LangBot server config must be an object.")
    if cfg.get("mode") != "stdio":
        raise ValueError('LangBot MCP server config must use mode: "stdio" for local Knolo.')
    if not isinstance(cfg.get("name"), str) or not cfg["name"].strip():
        raise ValueError("LangBot MCP server name must be a non-empty string.")
    extra = cfg.get("extra_args")
    if not isinstance(extra, dict):
        raise ValueError("extra_args object is required for stdio MCP servers.")
    cmd = extra.get("command")
    if not isinstance(cmd, str) or not cmd.strip():
        raise ValueError("extra_args.command must be a non-empty string.")
    args = extra.get("args")
    if not isinstance(args, list) or not all(isinstance(a, str) for a in args):
        raise ValueError("extra_args.args must be an array of strings (command and args stay separate).")
    if "--config" not in args:
        raise ValueError("args must pass --config <knolo-mcp.json> to @knolo/mcp.")
    idx = args.index("--config")
    if idx + 1 >= len(args) or not args[idx + 1]:
        raise ValueError("--config is missing a path argument.")
    env = extra.get("env", {})
    if not isinstance(env, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in env.items()):
        raise ValueError("extra_args.env must be an object of string keys and string values.")
    box = extra.get("box")
    if not isinstance(box, dict):
        raise ValueError("extra_args.box object is recommended for npx-based Knolo Box runs.")
    hp = box.get("host_path")
    if hp is not None and (not isinstance(hp, str) or not hp.startswith("/")):
        raise ValueError("box.host_path must be an absolute POSIX path on the LangBot host (inside allowed_mount_roots).")
    mode = box.get("host_path_mode", "ro")
    if mode not in ("ro", "rw"):
        raise ValueError('box.host_path_mode must be "ro" or "rw".')
    if mode == "ro":
        raise ValueError(
            'box.host_path_mode "ro" is the default in LangBot, but Knolo needs to write '
            'audit receipts into auditDir. Set host_path_mode to "rw" (or point auditDir '
            "at a separate writable directory)."
        )
    mem = box.get("memory_mb")
    if mem is not None and (not isinstance(mem, int) or isinstance(mem, bool) or mem < 1024):
        raise ValueError("box.memory_mb below 1024 risks Node/V8 OOM; 1536 MB is recommended for npx.")
    st = box.get("startup_timeout_sec", 300)
    if not isinstance(st, int) or isinstance(st, bool) or st < 30:
        raise ValueError("box.startup_timeout_sec must be an integer >= 30 (default 300).")
