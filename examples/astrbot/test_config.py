"""Offline unit tests for the AstrBot Knolo config and validator.

Standard library only. Run from the repository root:
    python examples/astrbot/test_config.py
"""

from __future__ import annotations

import json
import os
import unittest
from pathlib import Path
from unittest import mock

import server

HERE = Path(__file__).resolve().parent


class AstrBotConfigTest(unittest.TestCase):
    def test_committed_mcp_json_matches_published_pin(self) -> None:
        saved = json.loads((HERE / "mcp.json").read_text(encoding="utf-8"))
        self.assertEqual(saved, server.published_mcp_config())
        cfg = server.validate_astrbot_stdio_config(saved)
        self.assertEqual(cfg["command"], "npx")
        self.assertEqual(
            cfg["args"],
            ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"],
        )
        # Only stdio parameters go into StdioServerParameters(**cfg).
        self.assertEqual(sorted(cfg.keys()), ["args", "command"])

    def test_single_server_object_and_wrapper_resolve_identically(self) -> None:
        wrapped = server.published_mcp_config()
        single = server.single_server_config()
        self.assertEqual(server.unwrap_astrbot_config(wrapped), single)
        self.assertEqual(server.validate_astrbot_stdio_config(single), single)

    def test_only_first_mcp_servers_key_is_read_by_astrbot(self) -> None:
        multi = {
            "mcpServers": {
                "other": {"command": "python", "args": ["other.py"]},
                "knolo": server.single_server_config(),
            }
        }
        unwrapped = server.unwrap_astrbot_config(multi)
        self.assertEqual(unwrapped["command"], "python")
        # Exporting a single-server object avoids this first-key truncation.
        self.assertNotIn("mcpServers", server.single_server_config())

    def test_npx_is_in_default_allowlist(self) -> None:
        self.assertIn("npx", server.astrbot_allowlist({}))
        server.validate_astrbot_stdio_config({"command": "npx", "args": ["-y", "x"]}, {})

    def test_custom_allowlist_env_replaces_defaults(self) -> None:
        env = {server.ALLOWLIST_ENV: "uv"}
        self.assertEqual(server.astrbot_allowlist(env), {"uv"})
        with self.assertRaisesRegex(ValueError, "allowlist"):
            server.validate_astrbot_stdio_config({"command": "npx", "args": []}, env)
        server.validate_astrbot_stdio_config(
            {"command": "npx", "args": []}, {server.ALLOWLIST_ENV: "uv,npx"}
        )

    def test_windows_cmd_shim_normalizes_and_shell_wrappers_denied(self) -> None:
        cfg = server.validate_astrbot_stdio_config(
            {"command": r"C:\Program Files\nodejs\npx.cmd", "args": ["-y", "pkg"]},
            {},
        )
        self.assertTrue(cfg["command"].endswith("npx.cmd"))
        self.assertEqual(
            server.normalize_stdio_command_name("npx.CMD"), "npx"
        )
        for bad in ("cmd", "cmd.exe", "powershell", "bash"):
            with self.assertRaisesRegex(ValueError, "denied"):
                server.validate_astrbot_stdio_config({"command": bad, "args": ["/c", "npx"]}, {})

    def test_shell_metacharacters_and_control_chars_rejected(self) -> None:
        for bad_cmd in ("npx && touch /tmp/x", "npx|cat", "npx;id", "npx`id`", "npx$(id)"):
            with self.assertRaises(ValueError):
                server.validate_astrbot_stdio_config({"command": bad_cmd, "args": []}, {})
        with self.assertRaisesRegex(ValueError, "control characters"):
            server.validate_astrbot_stdio_config({"command": "npx", "args": ["a\nb"]}, {})

    def test_non_string_env_rejected(self) -> None:
        with self.assertRaisesRegex(ValueError, "env"):
            server.validate_astrbot_stdio_config(
                {"command": "npx", "args": [], "env": {"PORT": 1234}}, {}
            )

    def test_active_flag_stripped_and_url_config_rejected_for_stdio(self) -> None:
        cfg = server.validate_astrbot_stdio_config(
            {"command": "npx", "args": [], "active": True}, {}
        )
        self.assertNotIn("active", cfg)
        with self.assertRaisesRegex(ValueError, "URL"):
            server.validate_astrbot_stdio_config({"url": "http://127.0.0.1:8000/mcp"}, {})

    def test_command_args_env_overrides_and_validation(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            cfg = server.server_entry()
            self.assertEqual(cfg, server.single_server_config())
        p = Path("C:/tmp/knolo-test/knolo-mcp.json") if os.name == "nt" else Path("/tmp/knolo-test/knolo-mcp.json")
        if True:
            with mock.patch.dict(
                os.environ,
                {"KNOLO_MCP_CONFIG": str(p), "KNOLO_MCP_ARGS": '["-y","@knolo/mcp@0.2.6"]'},
                clear=True,
            ):
                path = server.mcp_config_path()
                self.assertEqual(path, p)
                _, args = server.command_args(path)
                self.assertEqual(args[-2:], ["--config", str(p)])
            with mock.patch.dict(
                os.environ,
                {"KNOLO_MCP_ARGS": '["--config"]'},
                clear=True,
            ):
                with self.assertRaisesRegex(ValueError, "missing a path"):
                    server.command_args(Path("/tmp/k.json"))
            with mock.patch.dict(os.environ, {"KNOLO_MCP_CONFIG": "relative.json"}, clear=True):
                with self.assertRaisesRegex(ValueError, "absolute"):
                    server.mcp_config_path()


if __name__ == "__main__":
    unittest.main(verbosity=2)
