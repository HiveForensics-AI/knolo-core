# Django Zero-Downtime Migrations, select_for_update Locking & N+1 Query Prevention Knowledge Pack

Production Django backend patterns for lock-safe schema migrations, row-level concurrency with select_for_update, and ORM query hygiene.

## Included Skills
- `django-zero-downtime-schema-migrations` - Expand-Contract Migrations, Concurrent Indexes & Lock Timeouts
- `django-select-for-update-and-atomic-boundaries` - select_for_update(of=...), Deadlock Ordering & transaction.on_commit
- `django-n-plus-one-and-bulk-operations` - N+1 Query Prevention, select_related/prefetch_related & Streaming Iterators

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a2f8ce06f8e302f967c1104ef0019f0c503dc517ddf7dba5b9ed32d00e7c627b`)
- Verified `stateRoot`: `sha256-e10b137ee1a43318b45f095cc21c5ccf104ff13be558379fcf0ca1443afaedc6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/django-orm-migrations-select-for-update-pack/build.mjs
node examples/django-orm-migrations-select-for-update-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
