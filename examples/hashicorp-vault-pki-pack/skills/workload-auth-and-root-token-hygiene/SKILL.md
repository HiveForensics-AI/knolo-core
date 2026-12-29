# Retiring Root Tokens and Hardening Workload Auth Methods

Using a long-lived `root` token or broad static periodic token inside CI/CD or Kubernetes pods eliminates every least-privilege guarantee Vault provides.

## Strict authentication hygiene

- **Revoke the initial `root` token** immediately after initial bootstrap (`vault token revoke <root>`); if an emergency break-glass root token is ever needed later, generate one ephemerally via `vault operator generate-root` requiring a quorum of unseal/recovery key holders, then revoke it immediately afterward!
- Prefer platform-attested identity auth methods over static secrets:
  - Kubernetes (`auth/kubernetes` with short-lived projected ServiceAccount JWTs bound to exact `bound_service_account_names` + `bound_service_account_namespaces` + `audience`).
  - Cloud / CI OIDC (`auth/jwt` bound strictly to exact `bound_subject` / `bound_claims`, NEVER wildcarding `repo:org/*`).
- When using **AppRole** on bare-metal/legacy hosts, bind `secret_id_bound_cidrs`, enforce `secret_id_num_uses=1` + short `secret_id_ttl`, and deliver `SecretID` strictly via **Response Wrapping** (`-wrap-ttl=60s`) so a leaked delivery token is detected immediately upon double-unwrap!
