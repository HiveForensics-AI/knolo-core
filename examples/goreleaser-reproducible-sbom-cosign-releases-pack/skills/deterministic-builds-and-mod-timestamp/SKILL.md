---
name: deterministic-builds-and-mod-timestamp
description: Pin GoReleaser trimpath, CGO_ENABLED=0, and mod_timestamp to produce byte-reproducible release archives.
---
# Byte-Reproducible GoReleaser Builds & Archive Normalization

## Operational Guidance
- Pass -trimpath in flags, set env: ['CGO_ENABLED=0'], and configure mod_timestamp: '{{ .CommitTimestamp }}' on builds and archives so rebuilding the same Git tag yields identical SHA-256 checksums.
- Inject version, commit, and commit-date ldflags without wall-clock now() timestamps so release verification does not drift across runners.
