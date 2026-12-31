---
name: separating-api-refresh-worker-and-cubestore
description: Split Cube API pods, Refresh Worker pods, and Cube Store router/worker nodes in production Kubernetes.
---
# Production Topology: API, Refresh Worker & Cube Store Separation

## Operational Guidance
- Always run Cube Refresh Worker (CUBEJS_REFRESH_WORKER=true) as a separate deployment from stateless Cube API pods so background pre-aggregation builds never contend with interactive user queries.
- Back Cube Store router and worker pods with S3/GCS storage and monitor queue wait times, cache hit ratio, and pre-aggregation build duration.
