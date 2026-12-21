---
name: macos-unified-log-collection
description: Collect an authorized, time-bounded macOS Unified Log archive, record the host version, and preserve the original with a SHA-256 digest.
---

# Collect a bounded macOS Unified Log archive

Use this workflow only on a device and time range you are authorized to examine. A `.logarchive` can contain sensitive operational details. This skill does not change logging configuration and does not erase logs.

## 1. Check the target tool and platform

Run the local help first; command options can vary by macOS release. Record the version next to the case notes.

```bash
sw_vers -productVersion
log help
log help collect
log help show
```

Some `log` operations require root privileges. Use them only when the case authorizes collection.

## 2. Collect the smallest useful interval

Choose a bounded interval appropriate to the question. Example for the previous three hours:

```bash
case_dir="$HOME/Desktop/unified-log-case-$(date +%Y%m%d-%H%M%S)"
mkdir -m 700 -p "$case_dir"
printf '%s\n' "macOS $(sw_vers -productVersion)" > "$case_dir/host-version.txt"
date -u '+collected-at-utc=%Y-%m-%dT%H:%M:%SZ' > "$case_dir/collection-time.txt"
archive="$case_dir/system.logarchive"
sudo log collect --last 3h --output "$archive"
shasum -a 256 "$archive" > "$archive.sha256"
```

The `--last` interval is relative to collection time. `log collect` also supports `--start`, `--size`, and `--output`; confirm exact syntax with the target's `log help collect`. Keep the archive and its digest access-controlled. Do not upload it to a public service.

## 3. Inspect without altering the source

Use `log show` or Console to read the binary archive. Do not assume the original archive is line-oriented text.

```bash
log stats --archive "$archive" --overview
log show --archive "$archive" --style compact \
  --predicate 'process == "sshd"' > "$case_dir/sshd-review.txt"
shasum -a 256 "$archive" > "$archive.sha256"
```

Keep the archive as the source evidence. Treat filtered text files as derived outputs; protect them too, because they may reveal usernames, paths, device details, or other sensitive information. If you create a working copy, retain the original hash and record what filtering you applied.

## Boundaries

Collection cannot restore messages that were never logged or were already purged. Debug and some info messages may not be persistent by default. The output can vary with macOS version, logging settings, storage pressure, and privacy redaction. A successful receipt for the Knowledge Image is not proof of the truth or completeness of host logs.

## Public references

- [Apple: Logging](https://developer.apple.com/documentation/os/logging)
- [Apple: Viewing Log Messages](https://developer.apple.com/documentation/os/viewing-log-messages)
- [`log(1)` manual](https://www.manpagez.com/man/1/log/)
