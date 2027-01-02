---
name: gitlab-ci-oidc-and-protected-variables
description: Eliminate static cloud keys in GitLab CI using id_tokens OIDC federation, protected variables, and dedicated prod runner tags.
---
# GitLab CI OIDC Auth & Secret Isolation

## Pipeline Security
- Replace long-lived AWS/GCP/Vault static CI keys in `gitlab` with short-lived OIDC `id_tokens` (`aud: https://sts.amazonaws.com`) scoped to specific `project_path`, `ref_protected == true`, and `environment` claims.
- Mark all deployment secrets as both **Protected** (accessible only on protected branches/tags) and **Masked**, and never allow untrusted fork MRs to run on privileged production runners—isolate prod deploy jobs via dedicated runner `tags`.
- Pin included CI templates and container images by commit SHA or `@sha256:` digest rather than mutable `:latest` tags.
