"""Register a line-level citation tool on a caller-owned Chatlas Chat."""

import json
import re
import shutil
import unicodedata
from pathlib import Path
from typing import Literal

from chatlas import Chat, ContentToolResult, Tool

SERVER = Path(__file__).resolve().parents[2] / "packages/mcp/bin/knolo-mcp.mjs"
TOOLS = ("knolo_verify", "knolo_search", "knolo_get")
LINK = ("imageId", "stateRoot", "planRoot", "resultRoot", "receiptId", "match")


def _contains(line, phrase):
    # Python's \b treats Unicode marks as separators. Check even overlapping matches.
    for match in re.finditer(rf"(?=\b(?ai:{phrase})\b)", line):
        start = match.start()
        end = start + len(phrase)
        if start and unicodedata.category(line[start - 1]).startswith("M"):
            continue
        if end < len(line) and unicodedata.category(line[end]).startswith("M"):
            continue
        return True
    return False


def _lines(hit, phrases):
    # Knolo search returns a prefix. Only LF-terminated lines are complete.
    data = hit["excerpt"].encode("utf-8")
    if (
        type(hit["start"]) is not int
        or hit["start"] != 0
        or type(hit["end"]) is not int
        or hit["end"] != len(data)
    ):
        raise ValueError("Invalid excerpt range")
    start = hit["start"]
    for raw in data.split(b"\n")[:-1]:
        body = raw.removesuffix(b"\r")
        line = body.decode("utf-8")
        if line.splitlines() == [line] and all(
            _contains(line, phrase) for phrase in phrases
        ):
            yield start, start + len(body), line
        start += len(raw) + 1


def _lookup(tools, mount, edition, subject, detail):
    image = mount["id"]
    (verified,) = tools[f"{edition}_knolo_verify"](imageId=image).value["results"]
    if (
        verified["valid"] is not True
        or verified["imageId"] != image
        or verified["byteSha256"] != mount["sha256"]
        or verified["stateRoot"] != mount["stateRoot"]
    ):
        raise ValueError("Unexpected image")

    result = tools[f"{edition}_knolo_search"](
        query=f'"{subject}" "{detail}"', imageIds=[image], limit=2
    ).value
    (receipt,) = result["receipts"]
    extra = {key: receipt[key] for key in LINK}
    extra["byteSha256"] = verified["byteSha256"]
    hits = result["hits"]
    if (
        receipt["imageId"] != image
        or receipt["stateRoot"] != mount["stateRoot"]
        or not all(isinstance(v, str) and v for v in extra.values())
        or not isinstance(hits, list)
        or receipt["match"] not in (("all", "partial") if hits else ("none",))
        or any(hit[k] != receipt[k] for hit in hits for k in LINK)
    ):
        raise ValueError("Inconsistent receipt")

    def decline(reason):
        return ContentToolResult(
            value={"edition": edition, "status": "declined", "reason": reason},
            extra=extra,
        )

    if not hits:
        return decline("no_hits")
    if len(hits) != 1:
        return decline("multiple_hits")
    hit = hits[0]
    if not isinstance(hit["objectId"], str) or not hit["objectId"]:
        raise ValueError("Missing object ID")
    extra["hit"] = {key: hit[key] for key in ("objectId", "start", "end")}
    if receipt["match"] != "all":
        return decline("partial")
    lines = list(_lines(hit, (subject, detail)))
    if len(lines) != 1:
        return decline("multiple_lines" if lines else "no_line")

    start, end, line = lines[0]
    request = {
        "imageId": image,
        "objectId": hit["objectId"],
        "stateRoot": hit["stateRoot"],
        "start": start,
        "end": end,
    }
    read = tools[f"{edition}_knolo_get"](**request).value
    if read["content"] != line or any(
        type(read[k]) is not type(v) or read[k] != v for k, v in request.items()
    ):
        raise ValueError("Inconsistent readback")
    extra["line"] = {"start": start, "end": end}
    return ContentToolResult(
        value={"edition": edition, "status": "quoted", "line": line}, extra=extra
    )


def install(chat: Chat, *, published: Path, draft: Path) -> None:
    """Use two pinned single-mount configs inside a fresh 'with Chat(...)'."""
    if chat.get_tools():
        raise ValueError("Use a dedicated Chat with no tools")
    node = shutil.which("node")
    if not node:
        raise FileNotFoundError("node")
    mounts = {}
    configs = {"published": Path(published).resolve(), "draft": Path(draft).resolve()}
    for name, path in configs.items():
        config = json.loads(path.read_bytes())
        if "autoRebuild" in config or config.get("maxHits", 2) < 2:
            raise ValueError("Use a static image and allow at least two hits")
        (mount,) = config["mounts"]
        if not (mount.get("id") and mount.get("sha256") and mount.get("stateRoot")):
            raise ValueError("Expected a pinned mount")
        mounts[name] = mount

    def quote_line(
        edition: Literal["published", "draft"], subject: str, detail: str
    ) -> ContentToolResult:
        """Quote one complete line containing both English phrases in the selected edition."""
        if not isinstance(edition, str) or edition not in mounts:
            return ContentToolResult(value={"status": "invalid", "reason": "edition"})
        if not all(
            isinstance(p, str)
            and len(p) <= 128
            and re.fullmatch(r"[A-Za-z0-9]+(?: [A-Za-z0-9]+)*", p)
            for p in (subject, detail)
        ):
            return ContentToolResult(
                value={"edition": edition, "status": "invalid", "reason": "phrase"}
            )
        try:
            return _lookup(tools, mounts[edition], edition, subject, detail)
        except Exception:  # noqa: BLE001
            # MCP errors may contain local paths. Never fall back to the excerpt.
            return ContentToolResult(value={"edition": edition, "status": "error"})

    try:
        for name, path in configs.items():
            chat.register_mcp_tools(
                command=str(Path(node).absolute()),
                args=[str(SERVER), "--config", str(path)],
                name=name,
                namespace=name,
                include_tools=list(TOOLS),
            )
        tools = {t.name: t.func for t in chat.get_tools() if isinstance(t, Tool)}
        if set(tools) != {f"{name}_{tool}" for name in configs for tool in TOOLS}:
            raise RuntimeError("Unexpected Knolo tool set")
    finally:
        chat.set_tools([])
    # Keep both stdio sessions alive until the caller closes the Chat.
    chat.set_tools([quote_line])
