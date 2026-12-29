"""Exercise the registered action without a browser, model or API key."""

import json
import subprocess
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from pydantic import ValidationError

from policy import QUERIES, PolicyUnavailable, policy_tools

PREPARE = Path(__file__).resolve().parents[1] / "google_adk_python/prepare-fixture.mjs"


async def invoke(tool, **arguments):
    # Use the schema and callable that Browser Use passes to its agent.
    parsed = tool.function_schema.validator.validate_python(arguments)
    return json.loads(await tool.function(**parsed))


class Smoke(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        directory = self.enterContext(TemporaryDirectory(prefix="knolo policy "))
        self.config = Path(
            subprocess.check_output(
                ["node", str(PREPARE), directory], encoding="utf-8"
            ).strip()
        )
        self.settings = json.loads(self.config.read_text(encoding="utf-8"))
        self.audit = Path(self.settings["auditDir"])

    async def test_quotes_and_receipts(self):
        async with policy_tools(self.config) as tools:
            self.assertEqual([tool.name for tool in tools.functions], ["quote_plan"])
            action = tools.functions[0]
            for args in ({"plan": "unknown"}, {"plan": "annual", "query": "page text"}):
                with self.assertRaises(ValidationError):
                    await invoke(action, **args)
            self.assertEqual(list(self.audit.glob("*.json")), [])

            answers = [await invoke(action, plan=p) for p in ("annual", "monthly")]
            self.assertEqual([a["plan"] for a in answers], ["annual", "monthly"])
            self.assertEqual(
                [a["quote"] for a in answers],
                [
                    "Annual enterprise refunds are available within 30 days.",
                    "Monthly plans are available within 14 days.",
                ],
            )
            self.assertNotEqual(
                answers[0]["source"]["objectId"], answers[1]["source"]["objectId"]
            )
            records = {
                p.stem: json.loads(p.read_text(encoding="utf-8"))
                for p in self.audit.glob("*.json")
            }
            self.assertEqual(len(records), 2)
            for answer, query in zip(answers, ("enterprise refunds", "monthly plans")):
                source = answer["source"]
                record = records[source["receiptId"]]
                self.assertEqual(record["version"], "openclaw-knolo-query-v1")
                self.assertEqual(record["query"], query)
                self.assertEqual(
                    source["stateRoot"], self.settings["mounts"][0]["stateRoot"]
                )
                for key in ("receiptId", "imageId", "stateRoot"):
                    self.assertEqual(source[key], record[key])
                ids = [r["objectId"] for r in record["returned"]]
                self.assertEqual(ids, [source["objectId"]])

    async def test_no_guess_or_stale_quote(self):
        async with policy_tools(self.config) as tools:
            action = tools.functions[0]
            await invoke(action, plan="annual")
            # Simulate a host query that matches both chunks in the real fixture.
            with patch.dict(QUERIES, annual="available"):
                with self.assertRaisesRegex(PolicyUnavailable, "exactly one"):
                    await invoke(action, plan="annual")

            # Even one hit is insufficient when a query term is missing.
            with patch.dict(QUERIES, annual="enterprise missing"):
                with self.assertRaisesRegex(PolicyUnavailable, "full match"):
                    await invoke(action, plan="annual")

            # Block receipt writes only inside this test's temporary fixture.
            self.audit.rename(self.audit.with_name("saved-audit"))
            self.audit.write_text("not a directory", encoding="utf-8")
            with self.assertRaisesRegex(PolicyUnavailable, "knolo_search"):
                await invoke(action, plan="annual")


if __name__ == "__main__":
    unittest.main()
