#!/usr/bin/env python3
"""Runnable SQLite FTS5 fixture proving the 5 skills in this pack (stdlib only).

Usage:
    python examples/sqlite-fts5-local-rag-pack/verify-sqlite-fts5.py
"""
from __future__ import annotations

import os
import re
import sqlite3
import tempfile
import unicodedata

SPECIAL_FOLD = str.maketrans({"đ": "d", "Đ": "d", "ł": "l", "Ł": "l", "ß": "ss"})


def fold_search_text(text: str) -> str:
    folded = text.translate(SPECIAL_FOLD)
    decomposed = unicodedata.normalize("NFD", folded)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return unicodedata.normalize("NFC", stripped.lower())


def to_safe_fts5_query(
    raw: str, *, phrase: bool = False, max_bytes: int = 512, max_tokens: int = 24
) -> str | None:
    text = unicodedata.normalize("NFC", raw or "")
    encoded = text.encode("utf-8")
    if len(encoded) > max_bytes:
        text = encoded[:max_bytes].decode("utf-8", errors="ignore")
    tokens = re.findall(r"[\w]+", text, flags=re.UNICODE)
    if not tokens:
        return None
    bounded = [t.replace('"', '""') for t in tokens[:max_tokens]]
    if phrase:
        return '"' + " ".join(bounded) + '"'
    return " ".join(f'"{t}"' for t in bounded)


def test_query_escaping(con: sqlite3.Connection) -> None:
    con.execute("CREATE TABLE qdocs (id INTEGER PRIMARY KEY, body TEXT)")
    con.execute("CREATE VIRTUAL TABLE q_fts USING fts5(body, content='qdocs', content_rowid='id')")
    con.execute("INSERT INTO qdocs(id, body) VALUES (1, '550e8400 e29b 41d4 a716 446655440000')")
    con.execute("INSERT INTO qdocs(id, body) VALUES (2, '446655440000 a716 41d4 e29b 550e8400')")
    con.execute("INSERT INTO q_fts(q_fts) VALUES('rebuild')")

    assert to_safe_fts5_query('!!! --- ""') is None
    tricky = to_safe_fts5_query('foo-bar:baz (test) NOT "unclosed')
    assert tricky is not None
    assert con.execute("SELECT rowid FROM q_fts WHERE q_fts MATCH ?", (tricky,)).fetchall() == []

    uuid_phrase = to_safe_fts5_query("550e8400-e29b-41d4-a716-446655440000", phrase=True)
    hits = [r[0] for r in con.execute("SELECT rowid FROM q_fts WHERE q_fts MATCH ?", (uuid_phrase,)).fetchall()]
    assert hits == [1], f"Expected exact ordered UUID match [1], got {hits}"


def test_vietnamese_folding_and_trigger_drift(con: sqlite3.Connection) -> None:
    con.execute(
        "CREATE TABLE docs (id INTEGER PRIMARY KEY, doc_key TEXT UNIQUE, title TEXT, display_text TEXT, search_text TEXT)"
    )
    con.execute(
        "CREATE VIRTUAL TABLE docs_fts USING fts5(title, search_text, content='docs', content_rowid='id', tokenize='unicode61 remove_diacritics 2')"
    )
    # Pre-existing row inserted BEFORE triggers are attached
    orig = "Đường dẫn kiểm thử"
    con.execute(
        "INSERT INTO docs(id, doc_key, title, display_text, search_text) VALUES (1, 'vn-01', 'note', ?, ?)",
        (orig, fold_search_text(orig)),
    )
    con.executescript(
        """
        CREATE TRIGGER docs_ai AFTER INSERT ON docs BEGIN
          INSERT INTO docs_fts(rowid, title, search_text) VALUES (new.id, new.title, new.search_text);
        END;
        CREATE TRIGGER docs_ad AFTER DELETE ON docs BEGIN
          INSERT INTO docs_fts(docs_fts, rowid, title, search_text) VALUES ('delete', old.id, old.title, old.search_text);
        END;
        CREATE TRIGGER docs_au AFTER UPDATE OF id, title, search_text ON docs BEGIN
          INSERT INTO docs_fts(docs_fts, rowid, title, search_text) VALUES ('delete', old.id, old.title, old.search_text);
          INSERT INTO docs_fts(rowid, title, search_text) VALUES (new.id, new.title, new.search_text);
        END;
        """
    )

    # Without initial rebuild, pre-existing row is invisible
    q_folded = to_safe_fts5_query(fold_search_text("đường dẫn"))
    assert con.execute("SELECT rowid FROM docs_fts WHERE docs_fts MATCH ?", (q_folded,)).fetchall() == []

    # Backfill fixes pre-existing row
    con.execute("INSERT INTO docs_fts(docs_fts) VALUES('rebuild')")
    con.execute("INSERT INTO docs_fts(docs_fts, rank) VALUES('integrity-check', 1)")

    for q_raw in ("đường dẫn", "duong dan", "ĐƯỜNG DẪN"):
        q = to_safe_fts5_query(fold_search_text(q_raw))
        rows = con.execute(
            "SELECT d.id, d.display_text FROM docs_fts JOIN docs d ON d.id = docs_fts.rowid WHERE docs_fts MATCH ?",
            (q,),
        ).fetchall()
        assert rows == [(1, orig)], f"Query {q_raw!r} failed: {rows}"

    # Verify id update stays clean with UPDATE OF id, title, search_text
    con.execute("UPDATE docs SET id = 3 WHERE id = 1")
    con.execute("INSERT INTO docs_fts(docs_fts, rank) VALUES('integrity-check', 1)")
    rows_after = con.execute(
        "SELECT d.id, d.display_text FROM docs_fts JOIN docs d ON d.id = docs_fts.rowid WHERE docs_fts MATCH ?",
        (q_folded,),
    ).fetchall()
    assert rows_after == [(3, orig)], f"Unexpected post-id-update rows: {rows_after}"

    # Deliberately introduce drift by dropping trigger & updating row; prove rank=1 catches it
    con.execute("DROP TRIGGER docs_au")
    con.execute("UPDATE docs SET search_text = ? WHERE id = 3", (fold_search_text("nội dung mới"),))
    drift_caught = False
    try:
        con.execute("INSERT INTO docs_fts(docs_fts, rank) VALUES('integrity-check', 1)")
    except sqlite3.DatabaseError:
        drift_caught = True
    assert drift_caught, "Expected integrity-check with rank=1 to catch content drift"


def test_deterministic_bm25_order() -> None:
    orders = []
    for reverse in (False, True):
        c = sqlite3.connect(":memory:")
        c.execute("CREATE TABLE b (id INTEGER PRIMARY KEY, doc_key TEXT, body TEXT)")
        c.execute("CREATE VIRTUAL TABLE b_fts USING fts5(body, content='b', content_rowid='id')")
        rows = [(1, "doc-b", "sqlite local rag"), (2, "doc-a", "sqlite local rag"), (3, "doc-c", "sqlite notes")]
        if reverse:
            rows = list(reversed(rows))
        for r in rows:
            c.execute("INSERT INTO b(id, doc_key, body) VALUES (?, ?, ?)", r)
        c.execute("INSERT INTO b_fts(b_fts) VALUES('rebuild')")
        got = [
            r[0]
            for r in c.execute(
                "SELECT b.doc_key FROM b_fts JOIN b ON b.id = b_fts.rowid WHERE b_fts MATCH '\"sqlite\"' ORDER BY bm25(b_fts, 1.0) ASC, b.doc_key ASC"
            ).fetchall()
        ]
        orders.append(got)
        c.close()
    assert orders[0] == ["doc-c", "doc-a", "doc-b"] and orders[0] == orders[1], f"Non-deterministic order: {orders}"


def test_wal_checkpoint_truncate() -> None:
    with tempfile.TemporaryDirectory(prefix="knolo-fts5-wal-") as tmp:
        db = os.path.join(tmp, "rag.db")
        con = sqlite3.connect(db)
        try:
            con.execute("PRAGMA journal_mode = WAL")
            con.execute("PRAGMA synchronous = NORMAL")
            con.execute("PRAGMA busy_timeout = 5000")
            con.execute("CREATE TABLE items (id INTEGER PRIMARY KEY, v TEXT)")
            con.executemany("INSERT INTO items(v) VALUES (?)", [(f"row-{i}",) for i in range(100)])
            con.commit()
            busy, log_frames, ckpt_frames = con.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
            assert busy == 0 and ckpt_frames == log_frames, (busy, log_frames, ckpt_frames)
            assert con.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        finally:
            con.close()


def main() -> None:
    con = sqlite3.connect(":memory:")
    try:
        test_query_escaping(con)
        test_vietnamese_folding_and_trigger_drift(con)
    finally:
        con.close()
    test_deterministic_bm25_order()
    test_wal_checkpoint_truncate()
    print(f"SQLITE_FTS5_FIXTURE_PASS sqlite={sqlite3.sqlite_version}")


if __name__ == "__main__":
    main()
