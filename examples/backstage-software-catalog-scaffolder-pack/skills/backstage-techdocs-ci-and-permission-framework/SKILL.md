---
name: backstage-techdocs-ci-and-permission-framework
description: Keep Backstage pods fast and secure by building TechDocs in CI (external builder) into S3/GCS and enabling the Backstage Permission Framework.
---
# TechDocs CI Architecture & Permissions

## Production Operations
- Always run TechDocs in **Recommended (`external`)** mode (`techdocs.builder: 'external'`): compile `mkdocs` documentation in each repo's CI pipeline and publish static outputs to S3/GCS—never leave `builder: 'local'` enabled in production, which runs Docker/MkDocs on the Backstage backend pod and causes OOMKills.
- Enable the Backstage **Permission Framework** with explicit policies restricting catalog deletion, Scaffolder prod-infra templates, and sensitive plugin actions.
- Monitor catalog processing loops (`catalog_processed_entities_count`, `catalog_processing_queue_delay`) and external GitHub API rate-limit consumption.
