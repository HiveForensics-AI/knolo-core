"""Run against a built knolo-core checkout. Uses only the repository's demo pack."""

import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FIXTURE = ROOT / "examples/google_adk_python/prepare-fixture.mjs"
SERVER = ROOT / "packages/mcp/bin/knolo-mcp.mjs"


def main():
    with TemporaryDirectory(prefix="knolo quote audit ") as folder:
        tmp = Path(folder)
        subprocess.run(["node", str(FIXTURE), str(tmp)], cwd=ROOT, check=True, timeout=60)
        config = tmp / "knolo-mcp.json"
        output = tmp / "review.xlsx"
        command = [
            sys.executable, str(HERE / "scripts/audit.py"), str(HERE / "demo.csv"),
            str(output), "--config", str(config), "--server", str(SERVER)
        ]
        subprocess.run(command, cwd=ROOT, check=True, timeout=140)
        book = load_workbook(output)
        data = list(book["Review"].values)[1:]
        sources = list(book["Sources"].values)[1:]
        book.close()
        if [row[:2] for row in data] != [
            ("A-01", "EXACT"), ("A-02", "REVIEW"), ("A-03", "NO_HITS")
        ]:
            raise RuntimeError("Unexpected review outcomes")
        if len(sources) != 3 or not sources[0][3] or sources[-1][3] is not None:
            raise RuntimeError("Expected one hit, one near miss and one empty receipt")
        payload = json.loads(config.read_text(encoding="utf-8"))
        pin = payload["mounts"][0]["stateRoot"]
        for source in sources:
            receipt = Path(payload["auditDir"]) / (source[2] + ".json")
            if source[4] != pin or not receipt.is_file():
                raise RuntimeError("Missing pinned row or local query receipt")
        text = b"Annual enterprise refunds are available within 30 days."
        start, end = sources[0][-2:]
        if text[start:end] != b"within 30 days" or sources[1][-2:] != (None, None):
            raise RuntimeError("Incorrect quote range")
        # Force a write error in this private temporary directory only.
        blocked = tmp / "regular-file"
        blocked.write_text("fixture", encoding="utf-8")
        payload["auditDir"] = str(blocked / "audit")
        config.write_text(json.dumps(payload), encoding="utf-8")
        output.unlink()
        failed = subprocess.run(command, cwd=ROOT, capture_output=True, timeout=140)
        if failed.returncode == 0 or output.exists():
            raise RuntimeError("Unavailable audit storage must stop the batch")
    print("PASS: pinned quote, near miss, empty receipt and unavailable audit storage")


if __name__ == "__main__":
    main()
