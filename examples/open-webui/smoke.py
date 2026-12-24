"""Call Knolo through mcpo. The Knolo process stays on stdio.

No model call. mcpo is the only process that listens, and it binds
127.0.0.1.
"""

from __future__ import annotations

import json
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import server

EXPECTED_TOOLS = [
    "/knolo_get",
    "/knolo_search",
    "/knolo_status",
    "/knolo_verify",
]


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def request(url: str, api_key: str | None, body: dict | None = None) -> tuple[int, str]:
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if api_key is not None:
        headers["Authorization"] = f"Bearer {api_key}"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            return response.status, response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode("utf-8")


def wait_ready(base: str, api_key: str, proc: subprocess.Popen[str]) -> None:
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            output = ""
            if proc.stdout is not None:
                output = proc.stdout.read()
            raise SystemExit(f"mcpo exited {proc.returncode}: {output}")
        try:
            status, _text = request(f"{base}/openapi.json", api_key)
        except urllib.error.URLError:
            time.sleep(0.2)
            continue
        if status == 200:
            return
        time.sleep(0.2)
    raise SystemExit("mcpo did not become ready")


def stop(proc: subprocess.Popen[str]) -> None:
    """End mcpo and the Knolo server that it started."""
    if proc.poll() is not None:
        return
    if os.name == "nt":
        # Windows has no os.killpg. /T ends the child processes too.
        subprocess.run(
            ["taskkill", "/T", "/F", "/PID", str(proc.pid)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        proc.wait(timeout=10)
        return
    os.killpg(proc.pid, signal.SIGTERM)
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        os.killpg(proc.pid, signal.SIGKILL)
        proc.wait(timeout=5)


def assert_bridge(config_path: Path) -> tuple[str, str]:
    mcpo = shutil.which("mcpo")
    if mcpo is None:
        raise SystemExit("mcpo is not on PATH")
    port = free_port()
    api_key = secrets.token_hex(16)
    command = server.knolo_command(config_path)
    if "--port" in command or "--host" in command:
        raise SystemExit(f"knolo command must not listen: {command}")
    proc = subprocess.Popen(
        [
            mcpo,
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--api-key",
            api_key,
            "--strict-auth",
            "--",
            *command,
        ],
        start_new_session=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    base = f"http://127.0.0.1:{port}"
    try:
        wait_ready(base, api_key, proc)
        status, spec_text = request(f"{base}/openapi.json", api_key)
        if status != 200:
            raise SystemExit(f"openapi {status} {spec_text}")
        paths = sorted(json.loads(spec_text).get("paths", {}))
        if paths != EXPECTED_TOOLS:
            raise SystemExit(f"paths {paths}")
        denied, _denied_body = request(f"{base}/knolo_status", None, {})
        if denied != 401:
            raise SystemExit(f"missing api key returned {denied}")
        status_code, status_text = request(f"{base}/knolo_status", api_key, {})
        if status_code != 200:
            raise SystemExit(f"status {status_code} {status_text}")
        mounts = json.loads(status_text).get("mounts")
        if not isinstance(mounts, list) or not mounts:
            raise SystemExit(f"mounts {mounts!r}")
        search_code, search_text = request(
            f"{base}/knolo_search",
            api_key,
            {"query": "enterprise refunds", "limit": 4},
        )
        if search_code != 200:
            raise SystemExit(f"search {search_code} {search_text}")
        body = json.loads(search_text)
        hits = body.get("hits")
        receipts = body.get("receipts")
        if not isinstance(hits, list) or len(hits) != 1:
            raise SystemExit(f"hits {hits!r}")
        excerpt = str(hits[0].get("excerpt", ""))
        if "Annual enterprise refunds" not in excerpt:
            raise SystemExit(f"excerpt {excerpt!r}")
        if not isinstance(receipts, list) or not receipts:
            raise SystemExit("missing receipt")
        receipt_id = receipts[0].get("receiptId")
        if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
            raise SystemExit(f"receiptId {receipt_id!r}")
        config = json.loads(config_path.read_text(encoding="utf-8"))
        receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if receipt.get("version") != "openclaw-knolo-query-v1":
            raise SystemExit(f"receipt version {receipt.get('version')!r}")
        return excerpt, receipt_id
    finally:
        stop(proc)


def main() -> None:
    config_path = server.mcp_config_path()
    if config_path is None:
        raise SystemExit("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.")
    excerpt, receipt_id = assert_bridge(config_path)
    json.dump(
        {
            "excerpt": excerpt,
            "receiptId": receipt_id,
            "bridge": "mcpo",
            "knoloListens": False,
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
