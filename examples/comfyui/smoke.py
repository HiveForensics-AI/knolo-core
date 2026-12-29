"""Exercise the registered node against a disposable real V5 image."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from knolo_prompt import NODE_CLASS_MAPPINGS


HERE = Path(__file__).resolve().parent


class PromptTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        env = dict(os.environ, TMP=temp.name, TEMP=temp.name, TMPDIR=temp.name)
        path = subprocess.check_output(
            ["node", str(HERE / "prepare-fixture.mjs")], env=env, encoding="utf-8"
        ).strip()
        cls.config_path = Path(path)
        cls.config = json.loads(cls.config_path.read_text(encoding="utf-8"))
        cls.graph = json.loads((HERE / "prompt-api.json").read_text(encoding="utf-8"))
        cls.node = NODE_CLASS_MAPPINGS[cls.graph["1"]["class_type"]]()

    def setUp(self):
        env = patch.dict(os.environ, KNOLO_COMFY_CONFIG=str(self.config_path))
        env.start()
        self.addCleanup(env.stop)

    def call_node(self, query):
        return getattr(self.node, self.node.FUNCTION)(query=query)

    def test_graph_and_receipt(self):
        self.assertEqual(self.node.RETURN_TYPES, ("STRING", "STRING"))
        query = self.graph["1"]["inputs"]["query"]
        outputs = self.call_node(query)
        excerpt, ref = [outputs[self.graph[n]["inputs"]["source"][1]] for n in ("2", "3")]
        self.assertIn("warm amber light", excerpt)
        citation = json.loads(ref)
        self.assertEqual(citation["stateRoot"], self.config["mounts"][0]["stateRoot"])
        path = Path(self.config["auditDir"]) / (citation["receiptId"] + ".json")
        record = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(record["caller"]["agentId"], "comfyui")
        self.assertEqual(record["match"], "all")
        self.assertEqual(record["returned"], [
            {key: citation[key] for key in ("objectId", "start", "end")}
        ])
        self.assertNotEqual(self.node.IS_CHANGED(query), self.node.IS_CHANGED(query))
        self.assertNotEqual(json.loads(self.call_node(query)[1])["receiptId"], citation["receiptId"])

    def test_utf8_and_quotes(self):
        excerpt, ref = self.call_node('"青花"')
        self.assertIn("Paper crane", excerpt)
        self.assertEqual(json.loads(ref)["end"], len(excerpt.encode("utf-8")))

    def test_no_silent_fallback(self):
        for query in ("zebra", "paper weather", "lantern OR crane", "paper"):
            with self.subTest(query=query), self.assertRaisesRegex(
                RuntimeError, "Multiple style|No full match"
            ):
                self.call_node(query)

    def test_host_controls(self):
        for field, value, code in (
            ("sha256", "0" * 64, "IMAGE_INVALID"),
            ("agents", ["another-host"], "ACCESS_DENIED"),
        ):
            with self.subTest(field=field):
                config = json.loads(self.config_path.read_text(encoding="utf-8"))
                config["mounts"][0][field] = value
                alternate = self.config_path.with_name("alternate.json")
                alternate.write_text(json.dumps(config), encoding="utf-8")
                os.environ["KNOLO_COMFY_CONFIG"] = str(alternate)
                with self.assertRaisesRegex(RuntimeError, code):
                    self.call_node("paper crane")


if __name__ == "__main__":
    unittest.main()
