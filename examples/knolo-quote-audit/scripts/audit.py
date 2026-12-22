"""Compare literal CSV quotes with pinned Knolo reads and build a local review sheet."""

from __future__ import annotations

import argparse
import asyncio
import csv
import io
from collections import Counter
from pathlib import Path
from typing import Literal

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.utils.exceptions import IllegalCharacterError
from pydantic import BaseModel, ConfigDict, Field, ValidationError


class AuditError(Exception):
    pass


class Record(BaseModel):
    model_config = ConfigDict(strict=True, str_min_length=1)


class Receipt(Record):
    imageId: str
    stateRoot: str = Field(pattern=r"^sha256-[0-9a-f]{64}$")
    receiptId: str = Field(pattern=r"^qr_[0-9a-f]{24}$")
    planRoot: str
    resultRoot: str
    match: Literal["all", "any", "partial", "none"]


class Hit(Receipt):
    objectId: str
    excerpt: str
    start: int = Field(ge=0)
    end: int = Field(gt=0)


class Search(Record):
    version: int = Field(ge=1, le=1)
    hits: list[Hit]
    receipts: list[Receipt] = Field(min_length=1)


def cases(path: Path):
    rows = []
    ids = set()
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.reader(source, strict=True)
        if next(reader, None) != ["id", "query", "quote"]:
            raise AuditError("Expected CSV headers id,query,quote")
        for row in reader:
            if len(row) != 3 or not all(field.strip() for field in row):
                raise AuditError(f"Missing fields on CSV line {reader.line_num}")
            key, query, quote = row
            if key != key.strip() or key in ids or len(key) > 120:
                raise AuditError(f"Invalid or duplicate id on CSV line {reader.line_num}")
            if len(query.encode()) > 4096 or len(quote.encode()) > 65536:
                raise AuditError(f"Oversize field on CSV line {reader.line_num}")
            ids.add(key)
            rows.append((key, query, quote))
            if len(rows) > 100:
                raise AuditError("Use batches of at most 100 rows")
    if not rows:
        raise AuditError("No rows to review")
    return rows


async def call(session, name, args):
    result = await session.call_tool(name, args)
    if result.isError or not isinstance(result.structuredContent, dict):
        raise AuditError(f"{name} failed or returned no structured object")
    return result.structuredContent


async def locate(session, hit, quote):
    """Return one half-open byte span, only after rereading that exact range."""
    excerpt = hit.excerpt.encode()
    if hit.end - hit.start != len(excerpt):
        raise AuditError("Unexpected search excerpt length")
    offset = excerpt.find(quote.encode())
    if offset < 0:
        return None
    start = hit.start + offset
    end = start + len(quote.encode())
    args = dict(imageId=hit.imageId, objectId=hit.objectId, stateRoot=hit.stateRoot,
                start=start, end=end)
    read = await call(session, "knolo_get", args)
    if read.get("content") != quote or any(
        type(read.get(k)) is not type(v) or read[k] != v for k, v in args.items()
    ):
        raise AuditError("Pinned read did not reproduce the quote and range")
    return start, end


async def review(session, rows):
    results, sources = [], []
    for key, query, quote in rows:
        data = await call(session, "knolo_search", {"query": query, "limit": 8})
        search = Search.model_validate(data)
        receipts = {r.receiptId: r for r in search.receipts}
        if len(receipts) != len(search.receipts):
            raise AuditError("Duplicate receipt id")
        seen = set()
        matched = 0
        for hit in search.hits:
            receipt = receipts.get(hit.receiptId)
            if receipt is None or receipt.match == "none" or any(
                getattr(hit, k) != v for k, v in receipt.model_dump().items()
            ):
                raise AuditError("Hit does not match its search receipt")
            seen.add(hit.receiptId)
            span = await locate(session, hit, quote)
            if span:
                matched += 1
            sources.append([key, hit.imageId, hit.receiptId, hit.objectId, hit.stateRoot,
                            hit.match, *(span or (None, None))])
        for rid, r in receipts.items():
            if rid not in seen:
                sources.append([key, r.imageId, rid, None, r.stateRoot, r.match, None, None])
        status = "EXACT" if matched else ("REVIEW" if search.hits else "NO_HITS")
        results.append([key, status, len(search.hits), matched, len(receipts)])
    return results, sources


def sheet(book, name, labels, widths, rows):
    ws = book.create_sheet(name)
    ws.append(labels)
    for row in rows:
        if any(isinstance(v, str) and len(v) > 32767 for v in row):
            raise AuditError("Value exceeds the Excel cell size limit")
        ws.append(row)
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            if isinstance(cell.value, str):
                # Keep formula-like identifiers as literal strings, even in Excel.
                cell.data_type = "s"
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions
    ws.row_dimensions[1].height = 21
    for cell, width in zip(ws[1], widths, strict=True):
        cell.fill = PatternFill("solid", fgColor="163A50")
        cell.font = Font(color="FFFFFF", bold=True)
        ws.column_dimensions[get_column_letter(cell.column)].width = width
    return ws


def save(path, results, sources):
    book = Workbook()
    book.remove(book.active)
    main = sheet(book, "Review", ["ID", "Quote check", "Hits", "Exact hits", "Receipts"],
                 [28, 22, 14, 16, 16], results)
    colors = {"EXACT": "D4F4E4", "REVIEW": "FFE5A8", "NO_HITS": "E5EAF2"}
    for cell in main["B"][1:]:
        cell.fill = PatternFill("solid", fgColor=colors[cell.value])
    sheet(book, "Sources", ["ID", "Image", "Receipt", "Object", "State root", "Search match",
                            "Start byte", "End byte (exclusive)"],
          [28, 24, 34, 35, 80, 20, 18, 25], sources)
    output = io.BytesIO()
    book.save(output)
    with path.open("xb") as target:
        target.write(output.getbuffer())


async def run(params, rows):
    async with asyncio.timeout(120):
        async with stdio_client(params) as (reader, writer):
            async with ClientSession(reader, writer) as session:
                await session.initialize()
                return await review(session, rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--server", type=Path, help="Local checkout's knolo-mcp.mjs")
    args = parser.parse_args()
    if args.output.suffix.lower() != ".xlsx" or args.output.exists():
        parser.error("Choose a new .xlsx file")
    if not args.config.is_absolute() or not args.config.is_file():
        parser.error("Expected an absolute path to a local Knolo config file")
    command, flags = "knolo-mcp", []
    if args.server:
        if not args.server.is_file() or args.server.name != "knolo-mcp.mjs":
            parser.error("Expected a local knolo-mcp.mjs")
        command, flags = "node", [str(args.server.resolve())]
    params = StdioServerParameters(command=command, args=[*flags, "--config", str(args.config)])
    try:
        rows = cases(args.input)
        results, sources = asyncio.run(run(params, rows))
        save(args.output, results, sources)
    except AuditError as exc:
        parser.error(str(exc))
    except (ExceptionGroup, TimeoutError, ValidationError):
        parser.error("Incomplete Knolo session. Check the config, read policy and audit directory")
    except (OSError, csv.Error, UnicodeError, IllegalCharacterError):
        parser.error("Check the local server, UTF-8 input and output location")
    counts = Counter(row[1] for row in results)
    print(" ".join(f"{k}={counts[k]}" for k in ("EXACT", "REVIEW", "NO_HITS")))


if __name__ == "__main__":
    main()
