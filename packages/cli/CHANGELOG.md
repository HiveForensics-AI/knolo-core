# Changelog

All notable changes to `@knolo/cli` are documented in this file.
The package version stays at the current stamp until a release commit.
This file does not publish the package.

## Unreleased

### Added

- `knolo receipt summary <bundle.json | dir>... --pack <image | publisher/slug@version> [--pack ...] [--out <file>] [--allow-empty]`
  verifies every portable receipt bundle in the listed files and directories
  offline and prints one `knolo-receipt-summary-v1` report with per-bundle
  results and counts (verified, failed, query, evidence, redacted callers,
  decisions, principals, packs, duplicates). It exits 1 when any bundle
  fails or nothing was checked, unless `--allow-empty` is set. It does not
  contact a registry and writes nothing unless `--out` names a new file.
  See the receipt bundle guide.

### Changed

- `knolo search`, `knolo skill list`, and `knolo skill search` follow
  registry list pagination. `knolo search --json` prints the combined
  `packs` and omits `nextCursor`. Skill search filters the combined catalog
  on this machine and does not send the query. List prints every
  `publisher/name` from the pages that were read.

Reads GET /api/v1/packs one page at a time. Each request sends limit=100
and the same filters. When the response includes nextCursor, the next
request sends that value as cursor. The command stops when nextCursor is
absent, null, or empty. A registry that omits nextCursor returns that
single response. At most 100 pages are read. A longer catalog exits with
an error and does not print a partial list. A 400 invalid_cursor does the
same. Retry the command. A cursor is only valid with the same filters and
sort as the request that produced it.

Reads GET /api/v1/skills one page at a time. Each request sends limit=100
and the same filters. When the response includes nextCursor, the next
request sends that value as cursor. The command stops when nextCursor is
absent, null, or empty. A registry that omits nextCursor returns that
single response. At most 100 pages are read. A longer catalog exits with
an error and does not print a partial list. A 400 invalid_cursor does the
same. Retry the command. A cursor is only valid with the same filters and
sort as the request that produced it.
