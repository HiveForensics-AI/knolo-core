"""Run real Datasette Agent tools on two tiny, local SQLite databases."""

import asyncio
import json
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import closing
from fractions import Fraction
from pathlib import Path

from datasette.app import Datasette
from datasette_agent.tools import execute_agent_tool, get_agent_tools

HERE = Path(__file__).resolve().parent
CLI = HERE.parents[1] / "packages" / "cli" / "bin" / "knolo.mjs"
OPERATOR = {"id": "analyst"}
LOCAL_NOTE = "Only SQL should see this row value."


def build(root):
    subprocess.run(["node", HERE / "prepare-fixture.mjs", root], check=True)
    databases = []
    for database, value in [("legacy", 2), ("current", 3000)]:
        path = root / f"{database}.db"
        with closing(sqlite3.connect(path)) as db, db:
            db.execute(
                "create table runs(duration integer not null, lag integer, note text)"
            )
            db.execute("insert into runs values(?, 0, ?)", (value, LOCAL_NOTE))
        databases.append(str(path))
    config = json.loads((root / "datasette.json").read_text(encoding="utf-8"))
    return Datasette(databases, config=config, plugins_dir=str(HERE / "plugins"))


def replay(root, database, evidence):
    image = root / f"{database}.v5"
    bundle = root / f"{database}.receipt.json"
    receipt = evidence["receiptId"]
    subprocess.run(
        [
            "node",
            CLI,
            "receipt",
            "export",
            receipt,
            "--config",
            root / "knolo-mcp.json",
            "--out",
            bundle,
        ],
        stdout=subprocess.PIPE,
        check=True,
    )
    verified = json.loads(
        subprocess.check_output(
            ["node", CLI, "receipt", "verify", bundle, "--pack", image]
        )
    )
    assert verified["ok"] and verified["decision"] == "allow"
    assert verified["receiptId"] == receipt
    assert verified["stateRoot"] == evidence["stateRoot"]
    assert verified["integrity"] == "record-and-replay"
    raw = json.loads((root / "audit" / f"{receipt}.json").read_bytes())
    assert raw["query"] == "runduration" and LOCAL_NOTE not in json.dumps(raw)
    assert raw["imageId"] == evidence["imageId"]
    assert [row["objectId"] for row in raw["returned"]] == [evidence["objectId"]]


async def exercise(ds, root):
    tools = {t.name: t for t in await get_agent_tools(ds)}

    async def call(name, database, actor=OPERATOR, **kwargs):
        text = await execute_agent_tool(
            tools[name], ds, actor, arguments={"database": database, **kwargs}
        )
        return json.loads(text)

    async def meaning(database, column="duration", actor=OPERATOR):
        return await call(
            "describe_column_meaning", database, actor, table="runs", column=column
        )

    # No image queries until name, table visibility and schema checks succeed.
    assert await meaning("current", actor=None) == {"status": "unavailable"}
    assert await meaning("missing") == {"status": "unavailable"}
    assert await meaning("legacy", "unknown") == {"status": "unknown_column"}
    assert await meaning("legacy", "note") == {"status": "unmapped"}
    entries = ds.config["plugins"]["knolo-columns"]["columns"]
    first = entries[0]
    entries.append(first.copy())
    assert await meaning("legacy") == {"status": "ambiguous"}
    entries.pop()
    assert not list((root / "audit").glob("*.json"))

    values = {}
    definitions = {}
    columns = []
    seconds = Fraction(0)
    for name in ("legacy", "current"):
        schema = await call("describe_table", name, table="runs")
        columns.append(schema["columns"])
        definition = await meaning(name)
        assert definition["status"] == "defined"
        assert definition["evidence"]["imageId"] == f"{name}-dictionary"
        assert definition["database"] == name and definition["column"] == "duration"
        result = await call("sql_query", name, sql="select duration from runs")
        value = result["rows"][0]["duration"]
        values[name] = value
        definitions[name] = definition
        seconds += (
            value * {"s": Fraction(1), "ms": Fraction(1, 1000)}[definition["unit"]]
        )

    assert columns[0] == columns[1]
    assert sum(values.values()) == 3002 and seconds == 5
    assert [row["unit"] for row in definitions.values()] == ["s", "ms"]
    for name, row in definitions.items():
        await asyncio.to_thread(replay, root, name, row["evidence"])

    assert await meaning("legacy", "lag") == {"status": "ambiguous"}

    # A good hit in the wrong dictionary still names another database.
    entries[0] = {**first, "imageId": "current-dictionary"}
    assert await meaning("legacy") == {"status": "unavailable"}
    entries[0] = {**first, "tag": "noentry"}
    assert await meaning("legacy") == {"status": "no_definition"}
    entries[0] = first

    # A one-hit cap would make the conflicting records look unambiguous.
    config = root / "knolo-mcp.json"
    original = config.read_bytes()
    try:
        for column, change in (
            ("lag", {"maxHits": 1}),
            ("duration", {"maxExcerptBytes": 32}),
        ):
            config.write_text(
                json.dumps({**json.loads(original), **change}), encoding="utf-8"
            )
            assert await meaning("legacy", column) == {"status": "unavailable"}
    finally:
        config.write_bytes(original)

    # A missing image cannot fall back to the other database.
    image = root / "current.v5"
    moved = image.with_suffix(".offline")
    image.rename(moved)
    try:
        assert await meaning("current") == {"status": "unavailable"}
    finally:
        moved.rename(image)
    return {
        "values": values,
        "definitions": definitions,
        "seconds": int(seconds),
        "receiptsVerified": 2,
        "modelCalled": False,
    }


async def run(root):
    ds = build(root)
    try:
        await ds.invoke_startup()
        return await exercise(ds, root)
    finally:
        await ds.invoke_shutdown()
        ds.close()


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so the checks execute.")
    if len(sys.argv) > 1:
        result = asyncio.run(run(Path(sys.argv[1]).resolve()))
    else:
        with tempfile.TemporaryDirectory() as parent:
            result = asyncio.run(run(Path(parent) / "column example"))
    print(json.dumps(result, indent=2))
