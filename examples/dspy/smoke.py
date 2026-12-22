"""Exercise the real MCP server via DSPy's tool adapter without an LLM."""
import asyncio
import json

from bridge import READ_ONLY, run_with_tools


def decode(value):
    if isinstance(value, str):
        return json.loads(value)
    raise AssertionError(f"Unexpected tool result type: {type(value).__name__}")


async def check(tools):
    assert set(tools) == READ_ONLY, sorted(tools)
    result = decode(await tools["knolo_search"].acall(query="enterprise refunds", limit=4))
    assert len(result["hits"]) == 1, result
    hit = result["hits"][0]
    assert "Annual enterprise refunds" in hit["excerpt"], hit
    receipt = result["receipts"][0]["receiptId"]
    assert receipt.startswith("qr_"), receipt
    verified = decode(await tools["knolo_verify"].acall(imageId=hit["imageId"]))
    assert verified["results"][0]["valid"] is True, verified
    assert verified["results"][0]["stateRoot"] == hit["stateRoot"], verified
    return {"tools": sorted(tools), "receiptId": receipt, "imageVerified": True, "modelCalled": False}


if __name__ == "__main__":
    print(json.dumps(asyncio.run(run_with_tools(check))))
