# Lockfile history

`knolo.lock.json` still stores one current pin per pack: `version`,
`sha256`, and optional `stateRoot` and `license`. When a pin is replaced
with `--force` or otherwise updated to a different version or digest, the
previous pin is appended to an optional `history` array with `version`,
`sha256`, `stateRoot` when present, and `replacedAt`.

Old lock files without `history` stay valid. Current pin fields are
unchanged, so existing readers keep working.

```bash
knolo lock history
knolo lock history acme/refund-policy
```

`knolo receipt verify` and `knolo receipt cite` resolve
`publisher/slug@version` from the current pin, then from `history`, then
from the local cache. A receipt made against an earlier pin can still be
checked when those bytes remain cached. If the old bytes are gone, the
command fails and does not contact a registry.

History records pins. It does not keep old pack bytes forever. Cached
bytes follow the existing cache rules.
