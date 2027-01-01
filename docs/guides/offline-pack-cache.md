# Offline pack cache handoff

`knolo.lock.json` pins each knowledge pack by version, SHA-256 digest,
`stateRoot`, and license. The image bytes live in the content-addressed
cache under `~/.knolo/cache/sha256/<digest>.knolo`, and that cache exists only
on the machine that ran `knolo add`. A teammate or CI runner that has the same
lockfile but no network access cannot rebuild that cache.

`knolo cache` moves the locked bytes between two machines without a registry.
It checks, exports, and imports. It never fetches, never rebuilds an image,
never edits a lockfile or a mount config, and never replaces a cache file.

## Handoff

```text
source machine                         receiver machine
--------------                         ----------------
knolo.lock.json  ──── copy as-is ────▶  knolo.lock.json (identical bytes)
~/.knolo/cache/…  ┐
                  │ knolo cache export
                  └──▶ bundle/ ── transfer (USB, share) ──▶ bundle/
                       manifest.json                       │ knolo cache import
                       <sha256>.knolo …                    ▼
                                                    ~/.knolo/cache/sha256/
                                                    knolo cache check  → ready
                                                    knolo receipt verify
```

## Commands

```bash
# Source: see which pins are ready. Exit 1 if any pin is not ready.
knolo cache check
knolo cache check --json

# Source: export only the packs you name. Output is a new directory.
knolo cache export \
  --pack example-owner/refund-notes \
  --pack example-owner/shipping-faq \
  --out ./handoff/bundle \
  --confirm-redistribution

# Receiver: already has a lockfile with matching selected pins.
knolo cache check                          # 0 ready, the rest missing
knolo cache import ./handoff/bundle        # imports or reports present
knolo cache check                          # selected packs ready; others may remain missing
knolo cache import ./handoff/bundle --json # repeat is idempotent

# Receiver: verify an exported receipt with the pinned reference.
knolo receipt verify ./receipt.json --pack example-owner/refund-notes@1.0.0
```

`--lockfile <path>` replaces `./knolo.lock.json` for any command. Relative
paths resolve from the current directory.

## What a bundle contains

`manifest.json` (`knolo-cache-export-v1`) and one `<sha256>.knolo` file for each
distinct image. The manifest lists, for each selected pack, its name, version,
SHA-256, `stateRoot`, license, file name, and size. It holds no absolute
paths, lockfile registry URL, credentials, config, or transcripts in the manifest.
The image bytes themselves are copied unchanged; inspect and authorize their
contents before sharing.
Export copies only the names you pass. An unselected pack, an arbitrary file,
or a directory is never read or copied.

Two packs that share one image produce one file. Both entries point to it.

## Rules

- **Redistribution.** Export needs `--confirm-redistribution`, and each pack's
  lockfile license must be on this allowlist: Apache-2.0, BSD-2-Clause,
  BSD-3-Clause, CC-BY-4.0, CC0-1.0, ISC, MIT. A license string only records
  what the publisher declared. It does not prove that the content is public.
  The person who runs export must hold the rights to redistribute the pack.
- **All or nothing.** Export validates every selected pack before it writes.
  Import validates the whole bundle before it writes. If any check fails, the
  command exits 1 before publishing any image or manifest. Export publishes through temporary files
  and hard links. The manifest is published last, and a failed run removes
  only the files it created under ordinary I/O failure. An interrupted process may leave temporary files; rerun with a new output directory.
- **Exact pins.** Import requires each bundle entry to match the receiver's
  lockfile pin for the same pack in `version`, `sha256`, `stateRoot`, and
  `license`. Any difference fails the import with the field name.
- **No overwrite.** Export refuses an existing `--out` path. Import keeps a
  cache file whose bytes already match and refuses a file whose bytes differ.
  Remove or move the conflicting file yourself.
- **V5 only.** A V4 pack is reported as `incompatible`. It is not exported or
  imported.
- **No network.** No `cache` command contacts a registry or downloads bytes.

## Status values for `knolo cache check`

| Status         | Meaning                                                                  |
| -------------- | ------------------------------------------------------------------------ |
| `ready`        | Cache file exists, bytes match the pin, V5 verifies, `stateRoot` matches |
| `missing`      | No cache file at the pinned digest                                       |
| `unreadable`   | Path is not a regular file, is too large, or cannot be read              |
| `mismatched`   | Bytes do not hash to the pin, or `stateRoot` differs from the pin        |
| `incompatible` | Bytes are V4, not a Knowledge Image, or the pin has no `stateRoot`       |
| `corrupt`      | Bytes hash to the pin but fail V5 verification                           |
| `invalid`      | The lockfile entry itself is malformed                                   |

Exit codes: `0` success or all ready, `1` not ready or a refused operation,
`2` usage error.

## Limits

- The tests use fictional packs and two isolated HOME directories on one
  machine. They do not run on an air-gapped computer, and they do not prove
  that a bundle is safe to publish. The redistribution decision belongs to
  the publisher.
- Receipt verification after import depends on the receiver's `knolo.lock.json`
  and cache. Mount config, policy, and receipt validity are not changed by
  these commands.
- Export and import require a filesystem that supports hard links. The
  commands read image bytes into memory, so a bundle is limited to 512 MiB
  across distinct images and an 8 MiB manifest. Split larger handoffs.
