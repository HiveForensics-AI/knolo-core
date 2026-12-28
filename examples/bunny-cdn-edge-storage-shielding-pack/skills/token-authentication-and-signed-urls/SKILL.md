---
name: token-authentication-and-signed-urls
description: Protect paid downloads and HLS playlists using Bunny SHA-256 Token Authentication with tight TTLs and path scoping.
---
# URL Token Authentication, Directory Signing & Expiry Windows

## Signed Edge Access
- Use `token_path` directory-scoped signatures for HLS video segments (`/videos/123/`) with short expiration windows (e.g. 15-60 minutes) rather than embedding static secrets in client code.
- Enable SafeHop origin retries only for idempotent `GET`/`HEAD` requests and restrict direct origin access using origin firewall allowlists or a shared secret request header.
