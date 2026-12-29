# Patch Verification and Closure Evidence

## Rule

A pull request merge, package install command, or vendor ticket marked "resolved" is insufficient to close a CISA KEV finding. Closure requires reproducible evidence that the running runtime on every affected host no longer exposes the vulnerable code path.

## Verification Checklist

1. **Runtime Process Restart Check**: Updating a shared library (`openssl`, `glibc`, `zlib`) or runtime package on disk leaves long-running daemons executing the old vulnerable image in memory until restarted. Confirm daemon restart timestamps post-date package installation (`needrestart`, `lsof +L1`, container image digest rollout, or host reboot record).
2. **Immutable Artifact Digest Verification**: For container and serverless workloads, verify deployed pods and functions reference the rebuilt immutable image digest (`sha256:...`), not merely a mutable tag like `:latest` or `:stable`. Confirm base-image layers were rebuilt without stale cache layers.
3. **Authenticated Rescan Confirmation**: Run an authenticated vulnerability scanner check or vendor-supplied version probe against the live host rather than relying on banner strings alone. Record scanner plugin ID, target host identifier, UTC timestamp, and clean pass status.
4. **Dependency Lockfile Alignment**: For application-level CVEs (npm, PyPI, Maven, Cargo, Go modules), confirm both direct and transitive occurrences are resolved across lockfiles (`package-lock.json`, `poetry.lock`, `go.sum`, `Cargo.lock`) and deployed artifacts.
5. **Minimum Closure Bundle**: Attach to the change ticket: CVE ID, KEV `dueDate`, affected inventory count vs remediated count, pre-patch and post-patch verification outputs, and operator timestamp.
