# Changelog

All notable changes to `@knolo/cli` are documented in this file.
The package version stays at the current stamp until a release commit.
This file does not publish the package.

## Unreleased

### Fixed

- KITE and persona use the shared Core module loader to recover transient
  dependency import failures. Permanent failures retain the underlying error
  after bounded retries.
- Concurrent `knolo add` installations coordinate lockfile, cache, and output
  updates across processes. Pin validation runs again while destinations are
  locked. Failed commits roll back before releasing locks, and incomplete
  rollback retains locks and recoverable backups for operator recovery.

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
