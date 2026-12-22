"""Small MCP test double. The separate smoke uses the repository's Knolo server."""

from typing import Any

from mcp.server.fastmcp import FastMCP

server = FastMCP("local-quote-fixture", log_level="ERROR")
root = "sha256-" + "1" * 64
text = "À Zürich 🧾 Annual enterprise refunds are available within 30 days."
base = 17  # The excerpt begins inside the object.
receipt = dict(imageId="Support", stateRoot=root, receiptId="qr_" + "2" * 24,
               planRoot="plan", resultRoot="result", match="all")


@server.tool()
def knolo_search(query: str, limit: int) -> dict[str, Any]:
    if query == "unlistedquartzpolicy":
        return dict(version=1, hits=[], receipts=[dict(receipt, match="none")])
    hit = dict(receipt, objectId="case-01", excerpt=text, start=base, end=base + len(text.encode()))
    return dict(version=1, hits=[hit], receipts=[receipt])


@server.tool()
def knolo_get(imageId: str, objectId: str, stateRoot: str, start: int, end: int) -> dict[str, Any]:
    if (imageId, objectId, stateRoot) != ("Support", "case-01", root):
        raise ValueError("Wrong pinned read")
    value = text.encode()[start - base:end - base].decode()
    return dict(imageId=imageId, objectId=objectId, stateRoot=stateRoot,
                content=value, start=start, end=end)


if __name__ == "__main__":
    server.run(transport="stdio")
