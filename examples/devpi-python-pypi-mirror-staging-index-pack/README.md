# devpi Private PyPI Proxy & Staging Index Server, Wheel Mirroring, Inheritance Chains & Backup Operations Pack

Original Apache-2.0 engineering runbook covering devpi-server root/pypi caching, staged release index inheritance, PostgreSQL/SQLite storage, and tox/uv/pip trusted-index hygiene.

## Included Skills
- `index-inheritance-and-dependency-confusion-defense` - devpi Index Inheritance & Dependency-Confusion Prevention
- `replica-sync-and-consistent-export-backups` - devpi Primary/Replica Scaling & Consistent Backup Snapshots
- `scoped-upload-tokens-and-immutable-releases` - Immutable Production Indexes & Scoped CI Upload Tokens

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f0a0224e471b7ccd1f8d79712c3e123b53536400fbe66a98a2ccaa18a21d91a4`)
- Verified `stateRoot`: `sha256-ec1e5200642059deb43ad4b7470f21142cb358327016cfdad44875062a6e7eab`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/devpi-python-pypi-mirror-staging-index-pack/build.mjs
node examples/devpi-python-pypi-mirror-staging-index-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
