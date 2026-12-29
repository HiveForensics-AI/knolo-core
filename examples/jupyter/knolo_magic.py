"""Load with %load_ext knolo_magic in a trusted local IPython kernel."""

import json
import os
from pathlib import Path
import re
import subprocess

from IPython.core.error import UsageError
from IPython.core.magic import no_var_expand

BRIDGE = Path(__file__).with_name("query.mjs").resolve()


class Evidence:
    """Keep the result usable in Python. Only render quoted plain text."""

    def __init__(self, result):
        self.pin = result["pin"]
        self.hits = result["hits"]
        self.receipts = result["receipts"]

    def __repr__(self):
        lines = [f"Evidence pin {self.pin}"]
        for record in self.receipts:
            lines.append(
                f"{record['imageId']!a}  {record['match']!a}  {record['receiptId']!a}"
            )
        for hit in self.hits:
            lines.append(
                f"{hit['imageId']!a}  {hit['objectId']!a} "
                f"[{hit['start']}:{hit['end']}]  {hit['excerpt']!a}"
            )
        if not self.hits:
            lines.append("No matches")
        return "\n".join(lines)


@no_var_expand
def knolo(line):
    """%knolo [--expect HEX] query. Quotes, $names and braces are literal."""
    query = line.strip()
    expected = None
    if query.split(maxsplit=1)[:1] == ["--expect"]:
        parts = query.split(maxsplit=2)
        if len(parts) != 3 or not re.fullmatch("[0-9a-f]{64}", parts[1]):
            raise UsageError("Use %knolo --expect <64 lowercase hex digits> <query>")
        _, expected, query = parts
    if not query:
        raise UsageError("Supply a search query after %knolo")
    if not Path(os.environ.get("KNOLO_MCP_CONFIG", "")).is_absolute():
        raise UsageError("Set KNOLO_MCP_CONFIG to an absolute path in the kernel")

    try:
        run = subprocess.run(
            ["node", str(BRIDGE)],
            input=json.dumps({"query": query, "expected": expected}).encode(),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=30,
        )
    except (OSError, subprocess.TimeoutExpired):
        raise UsageError("Could not finish the local Node query within 30 seconds") from None
    if run.returncode == 3:
        raise UsageError("Evidence changed. Review a fresh search before updating the pin.")
    if run.returncode:
        raise UsageError("Knolo check failed. Check the build, config, pins and audit directory.")
    return Evidence(json.loads(run.stdout))


def load_ipython_extension(ipython):
    if ipython.find_line_magic("knolo") is not None:
        raise UsageError("A %knolo magic is already registered")
    ipython.register_magic_function(knolo, "line", "knolo")


def unload_ipython_extension(ipython):
    lines = ipython.magics_manager.magics["line"]
    if lines.get("knolo") is knolo:
        del lines["knolo"]
