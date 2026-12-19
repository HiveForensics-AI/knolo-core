"""Check the installed fragment entry point without sending a model request."""

import json
import os
import subprocess
import tempfile
from pathlib import Path
from unittest.mock import patch

import llm

ROOT = Path(__file__).resolve().parents[2]


def expect_error(loader, query, message):
    try:
        loader(query)
    except ValueError as error:
        assert message in str(error), str(error)
    else:
        raise AssertionError(f"Expected failure for {query!r}")


def main():
    with tempfile.TemporaryDirectory(prefix="knolo fragments ") as folder:
        config_path = subprocess.check_output(
            ["node", str(ROOT / "examples/google_adk_python/prepare-fixture.mjs"), folder],
            text=True,
        ).strip()
        config = json.loads(Path(config_path).read_text(encoding="utf-8"))
        env = {
            "KNOLO_MCP_CONFIG": config_path,
            "KNOLO_MCP_BIN": str(ROOT / "packages/mcp/bin/knolo-mcp.mjs"),
            "LLM_USER_PATH": folder,
        }
        with patch.dict(os.environ, env):
            loader = llm.get_fragment_loaders()["knolo"]
            fragment, = loader("enterprise refunds")
            assert isinstance(fragment, llm.Fragment)
            evidence = json.loads(fragment)
            assert "30 days" in evidence["excerpt"]
            assert evidence["stateRoot"] == config["mounts"][0]["stateRoot"]
            receipt_id = evidence["receiptId"]
            assert fragment.source == f"knolo:{receipt_id}:{evidence['objectId']}"
            receipt = Path(config["auditDir"]) / f"{receipt_id}.json"
            assert json.loads(receipt.read_text(encoding="utf-8"))["receiptId"] == receipt_id
            expect_error(loader, "aardvark", "no matching evidence")
            expect_error(loader, "  ", "search query")
            os.environ["KNOLO_MCP_CONFIG"] = "relative.json"
            expect_error(loader, "refunds", "absolute file path")
    print("LLM fragment discovery, evidence, receipt and failure cases passed")


if __name__ == "__main__":
    main()
