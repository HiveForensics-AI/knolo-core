---
name: uplink-caching-and-s3-storage-plugins
description: Tune Verdaccio uplink timeouts, max_fails, and S3/persistent storage for resilient CI npm installs.
---
# Resilient CI Proxy Caching & Persistent Tarball Storage

## Operational Guidance
- Configure Verdaccio uplinks.npmjs with realistic timeout, maxage, and fail_timeout settings so CI builds keep installing cached tarballs seamlessly during public npmjs.org outages.
- Back Verdaccio storage with persistent encrypted volumes (or audited S3/GCS storage plugins) and disable unpublish on production release packages so historical lockfiles remain reproducible forever.
