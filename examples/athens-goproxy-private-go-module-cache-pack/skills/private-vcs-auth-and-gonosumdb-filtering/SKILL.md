---
name: private-vcs-auth-and-gonosumdb-filtering
description: Use Athens FilterFile exclude/direct rules and scoped .netrc/SSH keys for private internal Go modules.
---
# Private Module Authentication & FilterFile Routing Rules

## Operational Guidance
- Configure ATHENS_FILTER_FILE with explicit D (direct VCS) rules for internal organization domains and E (exclude) rules for uncached paths, paired with developer/CI GONOSUMDB matching internal domains only.
- Provide Athens with a read-only machine token or deploy key scoped strictly to internal Go repositories, never exposing write tokens to the proxy container.
