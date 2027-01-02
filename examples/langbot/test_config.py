"""Offline unit tests for LangBot Box + Knolo config helpers.

Standard library only. Run from the repository root:
    python examples/langbot/test_config.py
"""

from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

import server

HERE = Path(__file__).resolve().parent


class LangBotKnoloConfigTest(unittest.TestCase):
    def test_server_json_matches_published_builder(self) -> None:
        saved = json.loads((HERE / "server.json").read_text(encoding="utf-8"))
        self.assertEqual(saved, server.published_server_config())
        server.validate_server_config(saved)
        self.assertEqual(saved["mode"], "stdio")
        self.assertEqual(saved["extra_args"]["command"], "npx")
        self.assertEqual(saved["extra_args"]["box"]["memory_mb"], 1536)

    def test_companion_mount_pins_match_repo_glama_pins(self) -> None:
        pins = json.loads(
            (HERE.parent / "glama" / "pins.json").read_text(encoding="utf-8")
        )
        comp = server.companion_knolo_mcp_config()
        m = comp["mounts"][0]
        self.assertEqual(m["sha256"], pins["sha256"])
        self.assertEqual(m["stateRoot"], pins["stateRoot"])
        # Paths inside knolo-mcp.json must be container-visible paths, not host paths.
        self.assertEqual(m["path"], "/workspace/demo.v5")
        self.assertEqual(m["policyPath"], "/workspace/policy.json")
        self.assertEqual(comp["auditDir"], "/workspace/audit")

    def test_mounted_args_rewrite_but_inner_config_paths_do_not(self) -> None:
        cfg = server.published_server_config()
        proc = server.resolve_box_process(cfg)
        self.assertEqual(proc["cwd"], "/workspace")
        idx = proc["args"].index("--config")
        self.assertEqual(proc["args"][idx + 1], "/workspace/knolo-mcp.json")
        # LangBot does not rewrite strings inside knolo-mcp.json, so companion config
        # must already use /workspace paths.
        comp = server.companion_knolo_mcp_config()
        self.assertEqual(comp["mounts"][0]["path"], "/workspace/demo.v5")

    def test_rewrite_mounted_path_boundaries(self) -> None:
        self.assertEqual(server.rewrite_mounted_path("/srv/knolo-pack/knolo-mcp.json", "/srv/knolo-pack"), "/workspace/knolo-mcp.json")
        self.assertEqual(server.rewrite_mounted_path("/srv/knolo-pack", "/srv/knolo-pack"), "/workspace")
        self.assertEqual(server.rewrite_mounted_path("/srv/knolo-pack-other/a.json", "/srv/knolo-pack"), "/srv/knolo-pack-other/a.json")
        self.assertEqual(server.rewrite_mounted_path("/etc/hosts", "/srv/knolo-pack"), "/etc/hosts")
        self.assertEqual(server.rewrite_mounted_path("/abs/config.json", None), "/abs/config.json")

    def test_default_ro_mode_is_rejected_for_knolo_audit(self) -> None:
        cfg = server.published_server_config()
        cfg["extra_args"]["box"]["host_path_mode"] = "ro"
        with self.assertRaisesRegex(ValueError, "audit"):
            server.validate_server_config(cfg)

    def test_missing_rw_host_path_with_default_ro_also_rejected(self) -> None:
        cfg = server.published_server_config()
        del cfg["extra_args"]["box"]["host_path_mode"]
        with self.assertRaisesRegex(ValueError, "host_path_mode"):
            server.validate_server_config(cfg)

    def test_low_memory_and_bad_mode_and_string_args_rejected(self) -> None:
        for key, val in [("memory_mb", 512), ("memory_mb", True), ("host_path_mode", "rx")]:
            cfg = server.published_server_config()
            cfg["extra_args"]["box"][key] = val
            with self.assertRaises(ValueError):
                server.validate_server_config(cfg)
        c2 = server.published_server_config()
        c2["mode"] = "remote"
        with self.assertRaisesRegex(ValueError, "stdio"):
            server.validate_server_config(c2)
        c3 = server.published_server_config()
        c3["extra_args"]["args"] = "-y @knolo/mcp@0.2.6"
        with self.assertRaisesRegex(ValueError, "array of strings"):
            server.validate_server_config(c3)

    def test_relative_host_path_and_missing_config_rejected(self) -> None:
        cfg = server.published_server_config()
        cfg["extra_args"]["box"]["host_path"] = "relative/dir"
        with self.assertRaisesRegex(ValueError, "absolute POSIX"):
            server.validate_server_config(cfg)
        c2 = server.published_server_config()
        c2["extra_args"]["args"] = ["-y", "@knolo/mcp@0.2.6"]
        with self.assertRaisesRegex(ValueError, "--config"):
            server.validate_server_config(c2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
