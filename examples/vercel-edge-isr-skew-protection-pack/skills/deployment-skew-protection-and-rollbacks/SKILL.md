---
name: deployment-skew-protection-and-rollbacks
description: Prevent client-server asset mismatch during rolling Vercel deployments using Skew Protection and immutable builds.
---
# Deployment Skew Protection, Atomic Aliases & Instant Rollbacks

## Zero-Mismatch Deployments
- Enable Vercel Skew Protection (`VERCEL_DEPLOYMENT_ID` cookie/header pinning) so active browser sessions keep hitting the exact deployment version whose JS chunks and Server Actions they loaded.
- Treat database migrations as expand-and-contract across two deploys so Instant Rollback to a prior immutable deployment never breaks against a dropped column.
