# Pigeonhole Sieve & Dovecot FTS Flatcurve (Xapian), Auto-Indexing & Quota Runbook Pack

Original Apache-2.0 engineering runbook covering Dovecot FTS Flatcurve Xapian full-text search, Pigeonhole Sieve pipe/imapsieve rules, and dovecot-indexer sizing.

## Included Skills
- `fts-flatcurve-xapian-indexing` - FTS Flatcurve (Xapian) Fast Local Mailbox Search
- `pigeonhole-imapsieve-and-script-limits` - Pigeonhole IMAPSieve Spam Learning & Resource Caps
- `indexer-worker-concurrency-and-monitoring` - Indexer-Worker Process Limits & Mail Search SLIs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fa76fee376700c04cf492e74470ed602e97e36e0ca64873264891516ccf05474`)
- Verified `stateRoot`: `sha256-f6bfcd233d91ce40de270a9a4fbdc6cafab59b708a5f2bd3f8273526d9c4d1c0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dovecot-pigeonhole-managesieve-fts-flatcurve-pack/build.mjs
node examples/dovecot-pigeonhole-managesieve-fts-flatcurve-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
