# Keycloak OIDC PKCE, Token Lifespans & Realm Hardening Pack

An original Apache-2.0 Knowledge Pack for IAM and security agents hardening Keycloak realms, PKCE S256 public clients, short-lived access tokens, refresh token rotation, and Infinispan clustering.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `433da0712de574c10e4153748021f98627b17b78f99ad760c3dbb8d85597edae` |
| State   | `sha256-6a5f4d7767f664c4a3e553891368d243832c5f85e8218f5b4bfb0d1fde9f6468` |
| Bundle  | `sha256-e1f15132ec6da9b9c59e5c99d691998246a3ed52e828fafed8a497784df8e0ee` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `pkce-redirect-uris-and-public-clients` | Practical rules & verification checklist |
| `token-lifespans-and-refresh-rotation` | Practical rules & verification checklist |
| `proxy-headers-and-ha-clustering` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/keycloak-oidc-token-session-hardening-pack/build.mjs
node examples/keycloak-oidc-token-session-hardening-pack/verify.mjs
```
