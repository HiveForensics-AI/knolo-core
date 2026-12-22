"""Discover and call Knolo tools through Strands without invoking a model."""
import json

from server import knolo_client


def body(result):
    if result.get("status") == "error" or result.get("isError"):
        raise AssertionError(result)
    content = result.get("content", [])
    if not content or "text" not in content[0]:
        raise AssertionError(f"Missing text content: {result!r}")
    return json.loads(content[0]["text"])


def main():
    client = knolo_client()
    client.start()
    try:
        tools = client.list_tools_sync()
        names = sorted(tool.tool_name for tool in tools)
        assert names == ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"], names
        result = body(client.call_tool_sync("search-1", "knolo_search", {"query": "enterprise refunds", "limit": 4}))
        assert len(result["hits"]) == 1
        assert "Annual enterprise refunds" in result["hits"][0]["excerpt"]
        assert result["receipts"][0]["receiptId"].startswith("qr_")
        checked = body(client.call_tool_sync("verify-1", "knolo_verify", {"imageId": result["hits"][0]["imageId"]}))
        assert checked["results"][0]["valid"] is True
        assert checked["results"][0]["stateRoot"] == result["hits"][0]["stateRoot"]
        print(json.dumps({"tools": names, "receiptId": result["receipts"][0]["receiptId"], "imageVerified": True, "modelCalled": False}))
    finally:
        client.stop(None, None, None)


if __name__ == "__main__":
    main()
