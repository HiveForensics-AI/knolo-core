"""Offline unit tests for examples/autogen (no live model or network calls)."""

from __future__ import annotations

import hashlib
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parents[2]
CORE_PYTHON_SRC = REPO_ROOT / "packages" / "core-python" / "src"
EXAMPLE_DIR = Path(__file__).resolve().parent
for p in (str(CORE_PYTHON_SRC), str(EXAMPLE_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from knolo import InvalidKnowledgeImageError  # noqa: E402

import agent  # noqa: E402

FIXTURE_PATH = REPO_ROOT / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
EXPECTED_STATE_ROOT = (
    "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694"
)
EXPECTED_OBJECT_ID = (
    "sha256-9be4abfdf50cd3d30a3bbcf0ada38f0b414849518ae465f32d415340f0545526"
)


class TestAutogenKnoloIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.raw_bytes = agent.load_image_bytes(FIXTURE_PATH)
        cls.image_sha256 = hashlib.sha256(cls.raw_bytes).hexdigest()
        cls.valid_pin = agent.ImagePin(
            sha256=cls.image_sha256,
            state_root=EXPECTED_STATE_ROOT,
        )

    def test_search_get_verify_status_and_receipt(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            audit_dir = Path(tmp) / "audit"
            rt = agent.PinnedKnoloRuntime(FIXTURE_PATH, self.valid_pin, audit_dir=audit_dir)

            status = json.loads(rt.knolo_status())
            self.assertTrue(status["mounted"])
            self.assertEqual(status["objectCount"], 1)

            search = json.loads(rt.knolo_search("hello", top_k=3))
            self.assertEqual(len(search["hits"]), 1)
            self.assertEqual(search["hits"][0]["objectId"], EXPECTED_OBJECT_ID)
            self.assertEqual(search["hits"][0]["excerpt"], "hello")
            receipt_id = search["receipts"][0]["receiptId"]
            self.assertTrue((audit_dir / f"{receipt_id}.json").is_file())

            got = json.loads(rt.knolo_get(EXPECTED_OBJECT_ID))
            self.assertEqual(got["text"], "hello")

            miss = json.loads(rt.knolo_get("sha256-" + "0" * 64))
            self.assertEqual(miss["error"], "NOT_FOUND")

            ver = json.loads(rt.knolo_verify())
            self.assertTrue(ver["valid"])
            self.assertEqual(ver["stateRoot"], EXPECTED_STATE_ROOT)

    def test_fail_closed_bad_sha256_and_state_root(self) -> None:
        with self.assertRaises(agent.PinMismatchError):
            agent.PinnedKnoloRuntime(FIXTURE_PATH, agent.ImagePin(sha256="a" * 64))

        with self.assertRaises(agent.PinMismatchError):
            agent.PinnedKnoloRuntime(
                FIXTURE_PATH,
                agent.ImagePin(sha256=self.image_sha256, state_root="sha256-" + "b" * 64),
            )

    def test_fail_closed_tampered_image_and_post_mount_tamper(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            img_file = Path(tmp) / "copy.knolo"
            img_file.write_bytes(self.raw_bytes)
            rt = agent.PinnedKnoloRuntime(img_file, self.valid_pin)
            self.assertTrue(json.loads(rt.knolo_verify())["valid"])

            # Tamper on disk after mount; knolo_verify must fail closed
            tampered = bytearray(self.raw_bytes)
            tampered[-1] ^= 0xFF
            img_file.write_bytes(bytes(tampered))
            ver = json.loads(rt.knolo_verify())
            self.assertFalse(ver["valid"])
            self.assertEqual(ver["error"], "IMAGE_INVALID")

            # Mounting tampered bytes with matching SHA-256 still fails V5 integrity
            tampered_sha = hashlib.sha256(bytes(tampered)).hexdigest()
            with self.assertRaises(InvalidKnowledgeImageError):
                agent.PinnedKnoloRuntime(img_file, agent.ImagePin(sha256=tampered_sha))

    def test_fail_closed_unwritable_audit_dir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            blocker = Path(tmp) / "file"
            blocker.write_text("x", encoding="utf-8")
            rt = agent.PinnedKnoloRuntime(
                FIXTURE_PATH, self.valid_pin, audit_dir=blocker / "audit"
            )
            with self.assertRaises(agent.AuditUnavailableError):
                rt.knolo_search("hello")

    def test_mcp_config_and_command_validation(self) -> None:
        with mock.patch.dict(os.environ, {"KNOLO_MCP_CONFIG": "relative/path.json"}, clear=False):
            with self.assertRaises(ValueError):
                agent.mcp_config_path()

        with mock.patch.dict(os.environ, {"KNOLO_MCP_ARGS": '{"not": "a list"}'}, clear=False):
            with self.assertRaises(ValueError):
                agent.mcp_server_command()

        with mock.patch.dict(
            os.environ,
            {
                "KNOLO_MCP_CONFIG": "/tmp/knolo-mcp.json",
                "KNOLO_MCP_COMMAND": "node",
                "KNOLO_MCP_ARGS": '["/tmp/knolo-mcp.mjs"]',
            },
            clear=False,
        ):
            self.assertEqual(agent.mcp_config_path(), Path("/tmp/knolo-mcp.json"))
            self.assertEqual(agent.mcp_server_command(), ("node", ["/tmp/knolo-mcp.mjs"]))

    def test_autogen_and_ag2_builders_with_stubs(self) -> None:
        rt = agent.PinnedKnoloRuntime(FIXTURE_PATH, self.valid_pin)

        # Stub autogen_agentchat + autogen_core + autogen_ext
        fake_agents_mod = types.ModuleType("autogen_agentchat.agents")
        fake_tools_mod = types.ModuleType("autogen_core.tools")
        fake_mcp_mod = types.ModuleType("autogen_ext.tools.mcp")

        class FakeFunctionTool:
            def __init__(self, fn, description):
                self.fn = fn
                self.name = fn.__name__
                self.description = description

        class FakeAssistantAgent:
            def __init__(self, name, model_client, tools, system_message):
                self.name = name
                self.model_client = model_client
                self.tools = tools
                self.system_message = system_message

        class FakeStdioServerParams:
            def __init__(self, command, args):
                self.command = command
                self.args = args

        fake_agents_mod.AssistantAgent = FakeAssistantAgent
        fake_tools_mod.FunctionTool = FakeFunctionTool
        fake_mcp_mod.StdioServerParams = FakeStdioServerParams

        # Stub AG2 (`autogen`)
        fake_ag2_mod = types.ModuleType("autogen")

        class FakeConversableAgent:
            def __init__(self, name, **kwargs):
                self.name = name
                self.kwargs = kwargs
                self.llm_tools = []
                self.exec_tools = []

            def register_for_llm(self, name, description):
                def deco(fn):
                    self.llm_tools.append((name, description, fn))
                    return fn
                return deco

            def register_for_execution(self, name):
                def deco(fn):
                    self.exec_tools.append((name, fn))
                    return fn
                return deco

        fake_ag2_mod.ConversableAgent = FakeConversableAgent

        stubbed = {
            "autogen_agentchat": types.ModuleType("autogen_agentchat"),
            "autogen_agentchat.agents": fake_agents_mod,
            "autogen_core": types.ModuleType("autogen_core"),
            "autogen_core.tools": fake_tools_mod,
            "autogen_ext": types.ModuleType("autogen_ext"),
            "autogen_ext.tools": types.ModuleType("autogen_ext.tools"),
            "autogen_ext.tools.mcp": fake_mcp_mod,
            "autogen": fake_ag2_mod,
        }
        with mock.patch.dict(sys.modules, stubbed):
            ag = agent.build_autogen_agent(model_client=object(), runtime=rt)
            self.assertEqual(ag.name, "knolo_reader")
            self.assertEqual(
                sorted(t.name for t in ag.tools),
                ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"],
            )

            reader, executor = agent.build_ag2_agents({"config_list": []}, rt)
            self.assertEqual(len(reader.llm_tools), 4)
            self.assertEqual(len(executor.exec_tools), 4)

            params = agent.build_autogen_mcp_params(Path("/tmp/knolo-mcp.json"))
            self.assertEqual(params.command, "npx")
            self.assertIn("@knolo/mcp@0.2.4", params.args)


if __name__ == "__main__":
    unittest.main()
