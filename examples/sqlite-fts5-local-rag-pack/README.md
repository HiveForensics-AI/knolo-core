# SQLite FTS5 Local RAG Pack (Apache-2.0)

A portable, deterministic **Knolo Knowledge Pack** covering practical failure modes when building local-first, zero-vector-DB retrieval on SQLite FTS5 — including Vietnamese diacritics folding, exact UUID phrase escaping, WAL checkpoint checks, deterministic BM25 tie-breaking, and strict external-content drift detection (`integrity-check` with `rank = 1`).

> **Integrity disclaimer:** A verified receipt confirms **record-and-replay integrity** against the pinned pack digest (`sha256` + `stateRoot`). It does **not** prove that a technical claim is universally optimal for every SQLite build or workload.

## License
Apache-2.0 (original guidance authored for `HiveForensics-AI/knolo-core` challenge #294, Lane 3).

## Prerequisites (clean checkout)
Verified on **Windows**, **Node.js `v22.16.0`**, and **Python stdlib `sqlite3 3.39.4`**:
```bash
npm ci
npm run build
```
*(The MCP, Box, and CLI launchers load compiled artifacts from `dist/`.)*

## Included skills (5)
1. `skills/fts5-query-escaping/SKILL.md` — byte + token caps, neutralizing untrusted punctuation and FTS5 operators (`AND`/`OR`/`NOT`/`NEAR`), and phrase-quoting when token order (e.g. UUIDs) matters.
2. `skills/wal-checkpoint-concurrency/SKILL.md` — `WAL`, `busy_timeout`, short read transactions, checking `PRAGMA wal_checkpoint(TRUNCATE)` `(busy, log, checkpointed)` before copying/hashing, and Windows handle hygiene.
3. `skills/unicode-diacritics-folding/SKILL.md` — shared `foldSearchText()` used at **both** ingest and query time with `unicode61 remove_diacritics 2`, explicit `đ/ł/ß` mapping, external-content sync, and verbatim `display_text` citations.
4. `skills/bm25-deterministic-tiebreaking/SKILL.md` — ascending negative `bm25()` scores, explicit column weights, unique tie-breakers, and fixed read snapshots for keyset pagination.
5. `skills/incremental-index-sync-triggers/SKILL.md` — external-content FTS5 triggers with `'delete'`, initial `rebuild` backfill, `UPDATE OF id, title, search_text`, and strict drift checks via `VALUES('integrity-check', 1)`.

## Pin digests
- **Image:** `verification/skills.v5` (`36,926` bytes)
- **SHA-256:** `c32d3ca4bd0914889fe2ccd29249b6128a4df3c5449081459ecbce6889691088`
- **State root:** `sha256-72bab15ae8f3b93fcaf3f312eb18ac24a5e46062c4f680f9b24d9a8c0817df4e`
- **Verified sample receipt:** `qr_87be27d9b3d54274a13c14cb` (`redactedCaller: true`, `decision: "allow"`)
- **Tampered check:** `verification/search.verify-tampered.txt` (fails closed, exit code `1`)

## Quick verification (offline, zero model calls)
Run the Knolo pack/MCP/receipt smoke test:
```bash
node --test examples/sqlite-fts5-local-rag-pack/smoke.mjs
```

Run the live SQLite FTS5 fixture proving all 5 skills (escaping, exact UUID phrase order, Vietnamese `"Đường dẫn kiểm thử"` hit across accented/unaccented queries, `id` update trigger hygiene, `integrity-check` with `rank=1` catching drift, deterministic BM25 tie-breaking, and `wal_checkpoint(TRUNCATE)`):
```bash
python examples/sqlite-fts5-local-rag-pack/verify-sqlite-fts5.py
```

## Rebuild everything consistently from source
```bash
node examples/sqlite-fts5-local-rag-pack/build.mjs
```
Uses a fresh isolated temporary directory (never modifies or deletes an existing publisher `.knolo` folder) and regenerates `skills.v5`, `pins.json`, `export-report.json` (relative paths), `policy.json`, `search.receipt.json`, `search.verify.json`, `search.verify-tampered.txt`, and `search.cite.json` in one consistent run.

## Manual CLI commands
Bash / POSIX:
```bash
node packages/cli/bin/knolo.mjs verify examples/sqlite-fts5-local-rag-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt verify examples/sqlite-fts5-local-rag-pack/verification/search.receipt.json --pack examples/sqlite-fts5-local-rag-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/sqlite-fts5-local-rag-pack/verification/search.receipt.json --pack examples/sqlite-fts5-local-rag-pack/verification/skills.v5 --out /tmp/fts5-verified-answer.json
```

PowerShell (Windows):
```powershell
node packages/cli/bin/knolo.mjs verify examples/sqlite-fts5-local-rag-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt verify examples/sqlite-fts5-local-rag-pack/verification/search.receipt.json --pack examples/sqlite-fts5-local-rag-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/sqlite-fts5-local-rag-pack/verification/search.receipt.json --pack examples/sqlite-fts5-local-rag-pack/verification/skills.v5 --out "$env:TEMP\fts5-verified-answer.json"
```
