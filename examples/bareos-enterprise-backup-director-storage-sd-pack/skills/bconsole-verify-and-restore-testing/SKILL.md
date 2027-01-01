---
name: bconsole-verify-and-restore-testing
description: Catch bit-rot and broken FileSets early with scheduled Bareos Verify and test-restore runs.
---
# Automated Verify Jobs & Headless Restore Testing

## Operational Guidance
- Run bareos-dir -t and bareos-sd -t before reloading daemon configs and audit failed jobs with bconsole status dir.
- Execute periodic Level=VolumeToCatalog verify jobs and automated restore-to-tmp tests to confirm encryption keys, ACLs, and xattrs survive full recovery.
