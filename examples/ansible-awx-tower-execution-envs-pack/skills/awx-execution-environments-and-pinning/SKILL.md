---
name: awx-execution-environments-and-pinning
description: Eliminate Python virtualenv drift in Ansible AWX/AAP by building version-pinned OCI Execution Environments via ansible-builder and pinning image digests.
---
# AWX / AAP Execution Environments

## Reproducible Runtimes
- Build custom **Execution Environments (EE)** with `ansible-builder` pinning exact `ansible-core`, Python `requirements.txt`, OS `bindep.txt`, and `collections/requirements.yml` versions, pushing immutable tagged/digested OCI images (`ee-netops:2026.12.1`) to your internal Harbor/Artifactory registry in `awx`.
- Configure Projects to pin Git branches/tags cleanly with `Update Revision on Launch` (plus cache timeout) rather than letting jobs run unreviewed `HEAD` commits.
- Size AWX Kubernetes pod resource requests/limits per Container Group so heavy inventory jobs never starve the AWX web/task control plane.
