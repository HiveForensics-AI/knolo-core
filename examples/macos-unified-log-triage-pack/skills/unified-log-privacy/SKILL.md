---
name: macos-unified-log-privacy-and-limits
description: Interpret macOS Unified Log retention, privacy redaction, archive compatibility, and evidence limits without overclaiming.
---

# Privacy, retention, and evidence limits

## Retention is bounded, not a fixed time window

Apple describes Unified Logging as using memory and on-disk stores. Debug messages are generally not persisted by default; info messages may be kept in memory unless collected; persistent messages are subject to storage limits and older content can be purged. Configuration, workload, and operating-system behavior affect what remains available. Do not promise a fixed number of days or hours of retained history.

Collect promptly when authorized, choose the smallest useful window, and record when and how it was collected. An archive only contains information available at collection time; it cannot restore missing or purged events.

## Privacy redaction is expected

Apple's OSLog privacy system can hide interpolated values in displayed messages. A field shown as private or redacted is not necessarily absent from the original event, and a missing value is not proof that the underlying activity did not occur. Avoid broadening collection or enabling more verbose levels unless the case question requires it and the handling plan permits it.

Keep raw archives access-controlled and local. Before sharing, make a separate report, review it for identifiers and sensitive paths, and keep the original archive unchanged. A Knolo receipt can contain query/replay material; use only public or synthetic query terms for a shareable demonstration and follow the existing receipt guide.

## Record versions and preserve compatibility

Record `sw_vers -productVersion` and the target machine's `log help` output alongside case notes. Options, process names, subsystem names, and message content may vary by release. The `log(1)` manual notes that a log binary can reject an archive created by a future system version. Use a compatible reader, preferably the same or a newer supported macOS release, and retain the source archive's SHA-256 digest.

## Interpret matches conservatively

A predicate match is a candidate message to review, not a verified incident. No match does not prove absence: the event may not have been logged, may have aged out, may be redacted, or may use different names. Corroborate with other authorized sources when required. A Knowledge Image pin and receipt prove integrity/replay against that image; they do not prove the truth or completeness of a host log.

## Public references

- [Apple: Logging](https://developer.apple.com/documentation/os/logging)
- [Apple: Generating Log Messages from Your Code](https://developer.apple.com/documentation/os/generating-log-messages-from-your-code)
- [Apple: OSLog Privacy](https://developer.apple.com/documentation/os/oslogprivacy)
- [`log(1)` manual](https://www.manpagez.com/man/1/log/)
