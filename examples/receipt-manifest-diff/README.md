# Compare two receipt export inventories

A retention job ran overnight. Which receipts from yesterday's export are absent or have a different bundle digest today? Run this local example against two manifest.json files produced by `knolo receipt export --all`. Use the same source audit directory, filters and caller redaction mode for both exports. See [the export guide](../../docs/guides/receipt-bundle.md).

Node.js 22 or newer. No installation or network calls. From this directory run

```sh
node --test diff.test.mjs
node diff.mjs yesterday/manifest.json today/manifest.json
node diff.mjs yesterday/manifest.json today/manifest.json --csv --check > changes.csv
```

Review the exit code before using the CSV. Shell redirection can truncate an existing file. Use a new output path.

The default JSON output contains status counts, skipped counts, a caller redaction change flag and one row per unique receipt ID, sorted by ID. In CSV mode stdout contains only receiptId and status, with the summary on stderr. No receipt bodies, audit paths, skipped names, image IDs, principal values or hashes are exported. Receipt IDs may still be private. Keep the report local.

- added / missing indicate membership only. Expiry, a skipped record or a different selection can all explain a missing ID.
- changed / unchanged compare the recorded SHA-256 strings. A serialized representation change can change the digest.
- incomparable means the same ID occurs in both exports but the caller redaction modes differ.

With --check an added ID alone is fine. A missing ID, changed digest, redaction switch or increased skipped count returns 1. A successful run otherwise returns 0. Invalid arguments, unreadable JSON, duplicate IDs or invalid comparison fields return 2. Counts of skipped files do not identify individual changes in those files.

Only the v1 query export fields used for comparison are checked. This tool reads the two supplied JSON files in memory and never follows paths from them. It cannot authenticate a manifest or prove the underlying data is true. Verify any relevant receipt separately with knolo receipt verify and the correct pinned image.
