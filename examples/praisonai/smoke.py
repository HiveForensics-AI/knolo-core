"""Exercise the real PraisonAI MCP client and local Knolo server; no model."""
import json
from pathlib import Path
from integration import connect
from praisonaiagents import MCP

BASE = Path(__file__).resolve().parent
CONFIG = BASE / "fixture" / "knolo-mcp.json"
SERVER = BASE / "node_modules" / "@knolo" / "mcp" / "bin" / "knolo-mcp.mjs"
EXPECTED = {"knolo_get", "knolo_search", "knolo_status", "knolo_verify"}
QUERY = "annual enterprise refunds"
TEXT = "Annual enterprise refunds are available within 30 days."


def parse(tool, **kwargs):
    value = tool(**kwargs)
    if not isinstance(value, str):
        raise AssertionError(f"Unexpected tool result: {type(value).__name__}")
    return json.loads(value)


def assert_receipt_matches_hit(hit, receipt):
    """Correlate a persisted query record with the returned hit; not a cryptographic verify."""
    receipt_id = hit.get("receiptId")
    if not isinstance(receipt_id, str) or not receipt_id.startswith("qr_"):
        raise AssertionError("Search returned no receipt ID")
    if receipt.get("receiptId") != receipt_id:
        raise AssertionError("Receipt ID does not match the search response")
    if receipt.get("version") != "openclaw-knolo-query-v1":
        raise AssertionError("Unexpected receipt format")
    if receipt.get("imageId") != hit.get("imageId"):
        raise AssertionError("Receipt image ID does not match the search response")
    if receipt.get("stateRoot") != hit.get("stateRoot"):
        raise AssertionError("Receipt state root does not match the search response")

    if receipt.get("query") != QUERY.lower():
        raise AssertionError("Receipt query does not match the smoke query")
    query_result = receipt.get("queryResult", {})
    if query_result.get("stateRoot") != hit.get("stateRoot"):
        raise AssertionError("Receipt query result is for a different image state")
    query_hits = query_result.get("hits", [])
    if not any(
        item.get("objectId") == hit.get("objectId")
        and item.get("kind") == hit.get("kind")
        for item in query_hits
    ):
        raise AssertionError("Receipt query result does not contain the returned object")
    returned = receipt.get("returned", [])
    if not any(
        all(item.get(key) == hit.get(key) for key in ("objectId", "start", "end"))
        for item in returned
    ):
        raise AssertionError("Receipt returned-range does not match the search response")

    authorization = receipt.get("authorization", {})
    if authorization.get("decision") != "allow":
        raise AssertionError("Receipt does not record an allow decision")
    if authorization.get("stateRoot") != hit.get("stateRoot"):
        raise AssertionError("Receipt authorization root does not match the image")
    if not any(
        item.get("objectId") == hit.get("objectId")
        for item in authorization.get("allowedHits", [])
    ):
        raise AssertionError("Receipt does not authorize the returned object")
    return receipt_id


def main():
    client = connect(CONFIG, "node", SERVER, MCP)
    try:
        tools = {tool.__name__: tool for tool in client}
        if set(tools) != EXPECTED:
            raise AssertionError(f"Unexpected tool list: {sorted(tools)}")
        status = parse(tools["knolo_status"])
        if not any(m.get("imageId") == "handbook" and m.get("status") == "ready" for m in status.get("mounts", [])):
            raise AssertionError(f"Image not ready: {status}")
        result = parse(tools["knolo_search"], query="annual enterprise refunds")
        hits = result.get("hits", [])
        if len(hits) != 1 or hits[0].get("excerpt") != TEXT:
            raise AssertionError(f"Unexpected search hits: {hits}")
        hit = hits[0]
        config = json.loads(CONFIG.read_text(encoding="utf-8"))
        receipt_id = hit.get("receiptId", "")
        receipt_path = Path(config["auditDir"]) / f"{receipt_id}.json"
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        assert_receipt_matches_hit(hit, receipt)

        # knolo_verify checks the pinned image; it does not verify the query receipt.
        verified = parse(tools["knolo_verify"], imageId=hit["imageId"])
        if not any(x.get("valid") is True and x.get("stateRoot") == hit["stateRoot"] for x in verified.get("results", [])):
            raise AssertionError(f"Image verification failed: {verified}")
        retrieved = parse(tools["knolo_get"], **{k: hit[k] for k in ("imageId", "objectId", "stateRoot", "start", "end")})
        if retrieved.get("content") != TEXT:
            raise AssertionError("Retrieved content did not match search excerpt")
        print(json.dumps({"tools": sorted(tools), "search": "passed", "image_pin_verified": True, "query_receipt_correlated": True, "get": "passed", "model_called": False}))
    finally:
        client.shutdown()


if __name__ == "__main__":
    main()
