---
name: unicode-diacritics-folding
description: Handle Vietnamese and European diacritics deterministically in SQLite FTS5 by folding both ingest and query text while preserving verbatim display text.
---

# Unicode and Diacritics Folding for Local Search

## When to apply
Indexing multilingual technical notes, invoices, or Vietnamese/European text where users search both with and without accent marks.

## Design pattern
1. **Use one shared folding function at BOTH ingest time and query time.** Folding only stored text causes accented queries like `"đường dẫn"` to miss `"duong dan"` (especially for non-decomposing letters like `đ`/`Đ`, `ł`/`Ł`, `ß`).
2. **Configure `unicode61 remove_diacritics 2` explicitly.** It strips combining marks reliably across decomposed and composed Latin sequences.
3. **Map non-decomposing letters explicitly.** After `NFD` decomposition and stripping `\p{M}`, map `đ/Đ -> d`, `ł/Ł -> l`, `ß -> ss` in the shared helper.
4. **Keep citations anchored to verbatim text.** Store `display_text` untouched and index `search_text` via external-content triggers + an initial `rebuild` backfill so results always display original spelling.

## Shared helper + synchronized schema
```js
const SPECIAL_FOLD = { đ: 'd', Đ: 'd', ł: 'l', Ł: 'l', ß: 'ss' };

export function foldSearchText(input) {
  return String(input || '')
    .replace(/[đĐłŁß]/g, (ch) => SPECIAL_FOLD[ch])
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .normalize('NFC');
}
```

```sql
CREATE TABLE docs (
  id INTEGER PRIMARY KEY,
  display_text TEXT NOT NULL,
  search_text TEXT NOT NULL
);

CREATE VIRTUAL TABLE docs_fts USING fts5(
  search_text,
  content='docs',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER docs_ai AFTER INSERT ON docs BEGIN
  INSERT INTO docs_fts(rowid, search_text) VALUES (new.id, new.search_text);
END;

-- Run once when attaching triggers to an existing table:
INSERT INTO docs_fts(docs_fts) VALUES('rebuild');
```

## Verification checks
- Ingest `"Đường dẫn kiểm thử"` with `search_text = foldSearchText(display_text)`.
- Query with `foldSearchText("đường dẫn")` AND `foldSearchText("duong dan")`: both hit the exact same `id`.
- Returned citation text preserves `"Đường dẫn kiểm thử"` verbatim.
