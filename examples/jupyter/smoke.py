"""Run the example in a disposable Jupyter kernel without saving outputs."""

import json
import os
from pathlib import Path
import subprocess
import tempfile

import nbformat
from nbclient import NotebookClient

HERE = Path(__file__).resolve().parent


def smoke():
    with tempfile.TemporaryDirectory(prefix="knolo notebook ") as work:
        config = subprocess.check_output(
            ["node", str(HERE.parent / "google_adk_python" / "prepare-fixture.mjs"), work],
            text=True,
            timeout=30,
        ).strip()
        env = dict(os.environ, KNOLO_MCP_CONFIG=config, IPYTHONDIR=work)
        notebook = nbformat.read(HERE / "evidence.ipynb", as_version=4)
        nbformat.validate(notebook)
        notebook.cells.append(nbformat.v4.new_code_cell(CHECKS))
        client = NotebookClient(notebook, timeout=45, kernel_name="python3")
        client.execute(cwd=str(HERE), env=env)

        displays = [
            output["data"]
            for cell in notebook.cells
            for output in cell.get("outputs", [])
            if output["output_type"] == "execute_result"
        ]
        assert len(displays) == 3
        assert all(set(item) == {"text/plain"} for item in displays)
        assert "within 30 days" in displays[0]["text/plain"]
        logs = [
            json.loads(file.read_text(encoding="utf-8"))
            for file in (Path(work) / "audit").glob("qr_*.json")
        ]
        assert len(logs) == 5
        assert any(log["query"] == "$topic {topic}" for log in logs)
        assert all(log["caller"]["agentId"] == "mcp" for log in logs)
        print("Jupyter smoke passed with literal queries, replay, drift and pin checks.")


CHECKS = """
from IPython.core.error import UsageError
import json
import os
from pathlib import Path

shell = get_ipython()
topic = "enterprise refunds"
literal = %knolo $topic {topic}
assert not literal.hits and literal.receipts
assert "No matches" in repr(literal)

def refused(line, reason):
    try:
        shell.run_line_magic("knolo", line)
    except UsageError as exc:
        assert reason in str(exc), str(exc)
    else:
        raise AssertionError("Expected this search to stop")

refused("--expect too-short enterprise refunds", "64 lowercase")
refused("--expect " + checked.pin + " monthly plans", "Evidence changed")
config = Path(os.environ["KNOLO_MCP_CONFIG"])
saved = json.loads(config.read_text(encoding="utf-8"))
saved["maxExcerptBytes"] = 16
config.write_text(json.dumps(saved), encoding="utf-8")
refused("--expect " + checked.pin + " enterprise refunds", "Evidence changed")
saved["mounts"][0]["sha256"] = "0" * 64
config.write_text(json.dumps(saved), encoding="utf-8")
refused("enterprise refunds", "Knolo check failed")
%unload_ext knolo_magic
assert shell.find_line_magic("knolo") is None
"""


if __name__ == "__main__":
    smoke()
