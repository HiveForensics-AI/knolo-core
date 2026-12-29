"""Unit tests for marimo MCP config helpers and template validation."""

from __future__ import annotations

import importlib.util
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

EXAMPLE_DIR = Path(__file__).resolve().parent
if str(EXAMPLE_DIR) not in sys.path:
    sys.path.insert(0, str(EXAMPLE_DIR))

from marimo._config.config_schema import MCPServerStdioConfig
from marimo._server.ai.mcp.config import MCPServerDefinitionFactory
from marimo._server.ai.mcp.transport import MCPTransportType

import server


class MarimoServerConfigTests(unittest.TestCase):
    def test_mcp_config_path_unset_returns_none(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertIsNone(server.mcp_config_path())

    def test_mcp_config_path_rejects_relative_path(self) -> None:
        with mock.patch.dict(
            os.environ, {"KNOLO_MCP_CONFIG": "relative/knolo-mcp.json"}, clear=True
        ):
            with self.assertRaises(ValueError):
                server.mcp_config_path()

    def test_mcp_config_path_accepts_absolute_path(self) -> None:
        target = Path(tempfile.gettempdir()) / "knolo-mcp.json"
        with mock.patch.dict(
            os.environ, {"KNOLO_MCP_CONFIG": str(target)}, clear=True
        ):
            self.assertEqual(server.mcp_config_path(), target)

    def test_server_command_defaults_and_rejects_blank(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(server.server_command(), "npx")
        with mock.patch.dict(os.environ, {"KNOLO_MCP_COMMAND": "   "}, clear=True):
            with self.assertRaises(ValueError):
                server.server_command()

    def test_server_args_defaults_and_validates_json_array(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertEqual(server.server_args(), ["-y", server.PUBLISHED_PACKAGE])
        with mock.patch.dict(
            os.environ, {"KNOLO_MCP_ARGS": '["/tmp/knolo-mcp.mjs"]'}, clear=True
        ):
            self.assertEqual(server.server_args(), ["/tmp/knolo-mcp.mjs"])
        for bad in ("not-json", '{"a": 1}', "[1, 2]"):
            with mock.patch.dict(os.environ, {"KNOLO_MCP_ARGS": bad}, clear=True):
                with self.assertRaises(ValueError):
                    server.server_args()

    def test_template_marimo_toml_parses_as_stdio(self) -> None:
        mcp_cfg = server.load_marimo_toml_mcp_config(EXAMPLE_DIR / "marimo.toml")
        knolo_cfg = mcp_cfg.mcpServers.get(server.SERVER_NAME)
        self.assertIsInstance(knolo_cfg, MCPServerStdioConfig)
        definition = MCPServerDefinitionFactory.from_config(
            server.SERVER_NAME, knolo_cfg
        )
        self.assertEqual(definition.transport, MCPTransportType.STDIO)
        self.assertEqual(knolo_cfg.command, "npx")
        self.assertEqual(
            knolo_cfg.args,
            [
                "-y",
                server.PUBLISHED_PACKAGE,
                "--config",
                "/absolute/path/to/knolo-mcp.json",
            ],
        )

    def test_render_marimo_toml_round_trips_path_with_spaces(self) -> None:
        with tempfile.TemporaryDirectory(prefix="knolo marimo ") as tmp_dir:
            cfg_path = Path(tmp_dir) / "knolo-mcp.json"
            toml_path = Path(tmp_dir) / "marimo.toml"
            with mock.patch.dict(
                os.environ,
                {
                    "KNOLO_MCP_COMMAND": "node",
                    "KNOLO_MCP_ARGS": '["/opt/knolo/knolo-mcp.mjs"]',
                },
                clear=True,
            ):
                toml_path.write_text(
                    server.render_marimo_toml(cfg_path),
                    encoding="utf-8",
                )
            parsed = server.load_marimo_toml_mcp_config(toml_path)
            knolo_cfg = parsed.mcpServers[server.SERVER_NAME]
            self.assertIsInstance(knolo_cfg, MCPServerStdioConfig)
            self.assertEqual(knolo_cfg.command, "node")
            self.assertEqual(
                knolo_cfg.args,
                ["/opt/knolo/knolo-mcp.mjs", "--config", str(cfg_path)],
            )

    def test_notebook_module_defines_marimo_app(self) -> None:
        spec = importlib.util.spec_from_file_location(
            "knolo_marimo_notebook", EXAMPLE_DIR / "notebook.py"
        )
        self.assertIsNotNone(spec)
        self.assertIsNotNone(spec.loader)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.assertTrue(hasattr(module, "app"))


if __name__ == "__main__":
    unittest.main()
