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

`knolo receipt verify` and `knolo receipt cite` match both the requested
version and the receipt's image digest against the current pin and then
the history. If you replace `acme/refund-policy@1.0.0` with different bytes
under the same version, old receipts still select the original image.
The CLI reads only the matching file from the local cache. If that file
is missing, the check fails without contacting a registry.

History records pins. It does not keep old pack bytes forever. Cached
bytes follow the existing cache rules.
