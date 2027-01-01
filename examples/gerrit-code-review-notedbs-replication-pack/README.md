# Gerrit Code Review NoteDb Git Storage, Replication Plugin, Prolog/Submit Requirements & GC Pack

Original Apache-2.0 engineering runbook covering Gerrit NoteDb operations, multi-site replication, submit-requirements rules, SSH/HTTP tuning, and online Git GC.

## Included Skills
- `notedb-and-git-gc-maintenance` - NoteDb Storage Hygiene & Scheduled Git Repacking
- `submit-requirements-and-acl-inheritance` - Submit Requirements & Project ACL Inheritance
- `replication-plugin-and-sshd-tuning` - Mirror Replication Plugin & SSH/HTTP Pool Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 17aeea253580927992b4f5c98f94c2d35b62d185a5706f54dbe948145590e34d`)
- Verified `stateRoot`: `sha256-c9ba928e0710c9c54a99390a11c7fda9222a6934dcdffcf804aa458dfc9809a5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gerrit-code-review-notedbs-replication-pack/build.mjs
node examples/gerrit-code-review-notedbs-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
