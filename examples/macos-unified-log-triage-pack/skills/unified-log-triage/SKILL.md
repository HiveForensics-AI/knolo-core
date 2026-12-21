---
name: macos-unified-log-triage
description: Apply versioned predicate starting points to an authorized macOS Unified Log archive and interpret matches conservatively.
---

# Triage macOS Unified Logs with predicate starting points

These examples are **starting points, not stable detections**. Validate process and subsystem names on the target Mac before relying on them. Record `sw_vers -productVersion`; inspect `log help` and the archive's available content. The exact names and messages can change across OS releases and configurations.

```bash
archive="$HOME/Desktop/unified-log-case/system.logarchive"
```

## Authentication: sudo and SSH

```bash
log show --archive "$archive" --style compact \
  --predicate 'process == "sudo" OR process == "sshd"'
```

This is a process-name filter, not a complete authentication audit. Validate the names on the target build and consider the relevant time range and message level.

## TCC privacy decisions

```bash
log show --archive "$archive" --style compact \
  --predicate 'process == "tccd" OR subsystem CONTAINS[c] "TCC"'
```

Treat this as a way to locate possible permission-decision messages, not a definitive record of every access. The `subsystem` key only applies to messages emitted through the `os_log` APIs. Privacy formatting may hide values.

## Gatekeeper and XProtect-related assessments

```bash
log show --archive "$archive" --style compact \
  --predicate 'process == "syspolicyd" OR process CONTAINS[c] "XProtect"'
```

Confirm which process names exist on the target OS. A match is a lead for review; it does not establish malware presence, and no match does not establish a clean device.

## Persistence clues

```bash
log show --archive "$archive" --style compact \
  --predicate 'process == "launchd" OR eventMessage CONTAINS[c] "LaunchAgent" OR eventMessage CONTAINS[c] "LaunchDaemon"'
```

This is not a file-system inventory. It cannot enumerate every launch item, configuration change, or persistence technique. Correlate any match with authorized file and configuration evidence.

## Removable media clues

```bash
log show --archive "$archive" --style compact \
  --predicate 'process CONTAINS[c] "diskarbitration" OR subsystem CONTAINS[c] "DiskArbitration" OR eventMessage CONTAINS[c] "/Volumes/"'
```

Treat these matches as leads only. Names, paths, messages, and persistence may differ across releases and devices; absence of a match does not prove that no removable device was attached.

## Reduce noise and protect the output

Start with default-level messages. Add `--info` or `--debug` only if the question needs them and the additional volume and sensitivity are acceptable. Save derived output to a protected case directory. Keep unredacted archives local; if a report must be shared, create a separate reviewed copy and retain the original unchanged.

An empty result can mean a different process/subsystem name, redaction, retention limits, settings, time-range mismatch, or that the event was not logged. Do not translate an empty result into “no event occurred.”

## Predicate reference

`log show --predicate` uses NSPredicate-style clauses. The public `log(1)` manual documents `process`, `eventMessage`, `subsystem`, and `category`; it notes that `subsystem` and `category` apply to `os_log` messages. Confirm support and values with the `log` version on the target Mac.

- [Apple: Viewing Log Messages](https://developer.apple.com/documentation/os/viewing-log-messages)
- [`log(1)` manual, predicate filtering](https://www.manpagez.com/man/1/log/)
