"""AstrBot stdio MCP settings and config validation helpers for Knolo.

The host owns the model. Importing this module does not connect to AstrBot,
spawn a server, or call a model. AstrBot's MCP client passes validated stdio
dictionaries straight into ``mcp.StdioServerParameters(**cfg)``, so this
example keeps only ``command`` and ``args`` in each server entry.
"""

from __future__ import annotations

import json
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
from typing import Mapping

PUBLISHED_PACKAGE = "@knolo/mcp@0.2.6"
PUBLISHED_COMMAND = "npx"
PUBLISHED_ARGS = ["-y", PUBLISHED_PACKAGE]
PLACEHOLDER_CONFIG = "/absolute/knolo-mcp.json"
SERVER_NAME = "knolo"

# Mirrored from AstrBot astrbot/core/agent/mcp_client.py (pinned in README).
# AstrBot reads ASTRBOT_MCP_STDIO_ALLOWED_COMMANDS by REPLACING the default set.
ALLOWLIST_ENV = "ASTRBOT_MCP_STDIO_ALLOWED_COMMANDS"
DEFAULT_STDIO_COMMAND_ALLOWLIST = frozenset(
    {
        "python",
        "python3",
        "py",
        "node",
        "npx",
        "npm",
        "pnpm",
        "yarn",
        "bun",
        "bunx",
        "deno",
        "uv",
        "uvx",
    }
)
DENIED_STDIO_COMMANDS = frozenset(
    {
        "bash", "sh", "zsh", "fish", "cmd", "cmd.exe", "powershell",
        "powershell.exe", "pwsh", "pwsh.exe", "osascript", "open", "curl",
        "wget", "nc", "netcat", "telnet", "ssh", "scp", "rm", "mv", "cp",
        "dd", "mkfs", "sudo", "su", "chmod", "chown", "kill", "killall",
        "shutdown", "reboot", "poweroff", "halt",
    }
)
SHELL_META_RE = re.compile(r"[\r\n\x00;&|<>`$]")
JS_INLINE_CODE_FLAGS = frozenset({"-e", "--eval", "-p", "--print"})


def mcp_config_path() -> Path | None:
    raw = os.environ.get("KNOLO_MCP_CONFIG", "").strip()
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        raise ValueError("KNOLO_MCP_CONFIG must be an absolute path.")
    return path


def server_args() -> list[str]:
    raw = os.environ.get("KNOLO_MCP_ARGS")
    if raw is None:
        return list(PUBLISHED_ARGS)
    parsed = json.loads(raw)
    if not isinstance(parsed, list) or not all(isinstance(item, str) for item in parsed):
        raise ValueError("KNOLO_MCP_ARGS must be a JSON array of strings.")
    return list(parsed)


def command_args(config: Path) -> tuple[str, list[str]]:
    command = os.environ.get("KNOLO_MCP_COMMAND", PUBLISHED_COMMAND)
    args = server_args()
    config_text = str(config)
    if "--config" in args:
        index = args.index("--config")
        if index + 1 >= len(args):
            raise ValueError("KNOLO_MCP_ARGS --config is missing a path.")
        updated = list(args)
        updated[index + 1] = config_text
        return command, updated
    return command, [*args, "--config", config_text]


def server_entry(config: Path | None = None) -> dict:
    if config is None:
        return {"command": PUBLISHED_COMMAND, "args": [*PUBLISHED_ARGS, "--config", PLACEHOLDER_CONFIG]}
    command, args = command_args(config)
    return {"command": command, "args": args}


def single_server_config(config: Path | None = None) -> dict:
    """Config for AstrBot's single-server JSON import (no wrapper needed)."""
    return server_entry(config)


def published_mcp_config() -> dict:
    return {"mcpServers": {SERVER_NAME: server_entry()}}


def normalize_stdio_command_name(command: str) -> str:
    """Match AstrBot _normalize_stdio_command_name on both path styles."""
    text = command.strip()
    name = (PureWindowsPath(text) if chr(92) in text else PurePosixPath(text)).name.lower()
    for suffix in (".exe", ".cmd", ".bat"):
        if name.endswith(suffix):
            return name[: -len(suffix)]
    return name


def unwrap_astrbot_config(config: dict) -> dict:
    """Match AstrBot _prepare_config: only the FIRST mcpServers entry is read."""
    if not isinstance(config, dict):
        raise ValueError("MCP config must be an object.")
    if config.get("mcpServers"):
        first_key = next(iter(config["mcpServers"]))
        inner = config["mcpServers"][first_key]
        cfg = dict(inner)
    else:
        cfg = dict(config)
    cfg.pop("active", None)
    return cfg


def astrbot_allowlist(environ: Mapping[str, str] | None = None) -> set[str]:
    env = os.environ if environ is None else environ
    allowed = set(DEFAULT_STDIO_COMMAND_ALLOWLIST)
    configured = env.get(ALLOWLIST_ENV, "")
    if configured.strip():
        allowed = {
            normalize_stdio_command_name(item)
            for item in configured.split(",")
            if item.strip()
        }
    return allowed


def validate_astrbot_stdio_config(
    config: dict, environ: Mapping[str, str] | None = None
) -> dict:
    """Validate a stdio entry with AstrBot's rules. Returns unwrapped config."""
    cfg = unwrap_astrbot_config(config)
    if "url" in cfg:
        raise ValueError("Expected a stdio config (command), got a URL config.")
    command = cfg.get("command")
    if not isinstance(command, str) or not command.strip():
        raise ValueError("MCP stdio server requires a non-empty command.")
    if SHELL_META_RE.search(command):
        raise ValueError("MCP stdio command contains unsafe shell metacharacters.")
    command_name = normalize_stdio_command_name(command)
    if command_name in DENIED_STDIO_COMMANDS or command.strip().lower() in DENIED_STDIO_COMMANDS:
        raise ValueError(f"MCP stdio command `{command}` is denied by AstrBot.")
    allowed = astrbot_allowlist(environ)
    if command_name not in allowed:
        raise ValueError(
            f"MCP stdio command `{command_name}` is not in AstrBot's allowlist. "
            f"Allowed: {sorted(allowed)}. Adjust {ALLOWLIST_ENV} (it replaces "
            "the default list, so keep npx in it)."
        )
    args = cfg.get("args")
    if args is not None:
        if not isinstance(args, list) or not all(isinstance(a, str) for a in args):
            raise ValueError("MCP stdio args must be a list of strings.")
        for arg in args:
            if "\x00" in arg or "\r" in arg or "\n" in arg:
                raise ValueError("MCP stdio args cannot contain control characters.")
            if command_name.startswith("python") or command_name == "py":
                if arg == "-c" or (arg.startswith("-") and not arg.startswith("--") and "c" in arg):
                    raise ValueError("Inline Python -c flags are not allowed by AstrBot.")
            if command_name in {"node", "deno", "bun"} or command_name.startswith("node"):
                if arg in JS_INLINE_CODE_FLAGS or arg == "eval":
                    raise ValueError("Inline JS eval flags are not allowed by AstrBot.")
    env = cfg.get("env")
    if env is not None and (
        not isinstance(env, dict)
        or not all(isinstance(k, str) and isinstance(v, str) for k, v in env.items())
    ):
        raise ValueError("MCP stdio env must be an object of string keys and string values.")
    return cfg
