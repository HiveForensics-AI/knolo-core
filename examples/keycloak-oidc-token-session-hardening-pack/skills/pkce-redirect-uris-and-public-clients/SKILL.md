# Keycloak OIDC Public Clients, PKCE S256 & Redirect URI Safety

## Closing OAuth Authorization-Code Interception Gaps
- Enforce **PKCE with `S256`** (`pkce.code.challenge.method=S256`) on all public clients (SPAs, mobile, CLI) and disable legacy **Implicit Flow** and **Resource Owner Password Credentials (Direct Access Grants)** on every production client.
- Never configure wildcard redirect URIs (`*` or `https://*.example.com/*`) or wildcard `Web Origins: *`; pin exact scheme + host + callback path values.
- Separate user realms from the built-in `master` admin realm, restrict `/admin` endpoints to internal VPN/bastion networks via reverse proxy, and enable Brute Force Detection on all user-facing realms.\n