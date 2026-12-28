"""One synchronous aisuite tool backed by a pinned local Knolo mount."""

import json
import subprocess
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from aisuite.mcp import MCPClient

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / "packages/mcp/bin/knolo-mcp.mjs"
CLI = ROOT / "packages/cli/bin/knolo.mjs"
NAMES = {"knolo_verify", "knolo_search", "knolo_get"}


class EvidenceError(RuntimeError):
    """The tool could not produce checked evidence."""


def receipt(*args):
    proc = subprocess.run(
        ["node", CLI, "receipt", *args], capture_output=True, timeout=30, check=True
    )
    return json.loads(proc.stdout)


def checked(value, expected):
    if not isinstance(value, dict) or any(
        value.get(k) != v for k, v in expected.items()
    ):
        raise EvidenceError("Mismatched Knolo evidence")


@contextmanager
def knolo_tool(config: Path, image_id: str):
    """Bind one trusted mount for the entire lifetime of the tool."""
    config = config.resolve(strict=True)
    mounts = json.loads(config.read_bytes())["mounts"]
    (mount,) = [m for m in mounts if m["id"] == image_id]
    pin = {"byteSha256": mount["sha256"], "stateRoot": mount["stateRoot"]}
    pack = Path(mount["path"])
    if not pack.is_absolute():
        raise ValueError("An absolute image path is required")

    with MCPClient(
        command="node", args=[str(SERVER), "--config", str(config)]
    ) as client:
        tools = {
            t.__name__: t
            for t in client.get_callable_tools(allowed_tools=sorted(NAMES))
        }
        if set(tools) != NAMES:
            raise EvidenceError("Incomplete Knolo tool set")

        def call(name, **params):
            # aisuite 0.2.0 returns the first MCP text item even for isError.
            raw = tools[name](**params)
            try:
                return json.loads(raw)
            except (TypeError, ValueError):
                code = str(raw).partition(":")[0]
                if code not in {
                    "AUDIT_UNAVAILABLE",
                    "IMAGE_INVALID",
                    "IMAGE_UNAVAILABLE",
                }:
                    code = "MCP_ERROR"
                raise EvidenceError(code) from None

        def knolo_quote(query: str) -> dict:
            """Return one all-term quote with a replayed search receipt, or no match."""
            # Let the server normalize the original query with JavaScript semantics.
            if not query:
                raise ValueError("A non-empty search is required")
            (status,) = call("knolo_verify", imageId=image_id)["results"]
            checked(status, {**pin, "imageId": image_id, "valid": True})
            result = call("knolo_search", query=query, imageIds=[image_id], limit=1)
            if not result["hits"] or result["hits"][0]["match"] != "all":
                return {"status": "no_full_match"}

            (hit,) = result["hits"]
            (proof,) = result["receipts"]
            checked(hit, {"imageId": image_id, "stateRoot": pin["stateRoot"]})
            checked(
                proof,
                {
                    k: hit[k]
                    for k in ("receiptId", "imageId", "stateRoot", "resultRoot")
                },
            )
            anchor = {
                k: hit[k] for k in ("imageId", "objectId", "stateRoot", "start", "end")
            }
            obj = call("knolo_get", **anchor)
            checked(obj, anchor)
            if obj["content"] != hit["excerpt"]:
                raise EvidenceError("Search and read disagree")

            rid = hit["receiptId"]
            with TemporaryDirectory() as tmp:
                bundle = Path(tmp) / "query.json"
                receipt("export", rid, "--config", config, "--out", bundle)
                report = receipt("verify", bundle, "--pack", pack)
                checked(
                    report, {**pin, "ok": True, "receiptId": rid, "decision": "allow"}
                )
                record = json.loads(bundle.read_bytes())["receipt"]
                checked(record, {"imageId": image_id, "hitCount": 1})
                checked(record["queryResult"], {"resultRoot": hit["resultRoot"]})
                (span,) = record["returned"]
                checked(span, {k: anchor[k] for k in ("objectId", "start", "end")})
                # The server can return a prefix with none of the matched terms.
                payload = {
                    "query": query,
                    "recordedQuery": record["query"],
                    "textQuery": record["queryResult"]["plan"]["textQuery"],
                    "content": obj["content"],
                }
                match = subprocess.check_output(
                    ["node", Path(__file__).with_name("check-excerpt.mjs")],
                    input=json.dumps(payload).encode(),
                    timeout=30,
                )
                if json.loads(match) is not True:
                    return {"status": "excerpt_incomplete"}
                citation = receipt("cite", bundle, "--pack", pack)
                checked(citation["pack"], pin)

            return {
                "status": "ok",
                "quote": obj["content"],
                "anchor": anchor,
                "receiptId": rid,
                "citation": citation,
            }

        yield knolo_quote
