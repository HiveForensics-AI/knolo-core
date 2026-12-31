---
name: privoxy-actions-and-upstream-forwarding
description: Use Privoxy user.action default-block rules and forward-socks5t chaining cleanly for controlled outbound hops.
---
# Privoxy Action Rules & Safe Upstream Forwarding

## Operational Guidance
- Author explicit { +block{Default deny} } / followed by narrowly scoped { -block } domain entries in user.action, testing rule evaluation via http://config.privoxy.org/show-url-info on loopback only (disable enable-edit-actions in production).
- Keep Privoxy max-client-connections and socket-timeout tuned to workload concurrency and disable remote toggle/edit UI endpoints.
