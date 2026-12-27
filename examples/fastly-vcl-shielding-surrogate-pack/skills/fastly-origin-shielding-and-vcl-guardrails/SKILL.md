---
name: fastly-origin-shielding-and-vcl-guardrails
description: Collapse global edge misses by 90% in Fastly with Origin Shielding while guarding VCL restarts and Request-Collapsing behavior.
---
# Origin Shielding & Restart-Safe VCL

## Edge Architecture
- Enable **Origin Shielding** on the Fastly PoP geographically closest to your origin datacenter/cloud region so 80+ global edge PoPs funnel misses through a single shield cache.
- Remember VCL runs **twice** (edge PoP + shield PoP) when shielding is active: guard request mutations, auth checks, and redirects with `if (!req.http.Fastly-FF)` or `if (fastly.ff.visits_this_service == 0)` so headers and URLs are not double-rewritten.
- Enable `req.enable_segmented_caching = true` for large video/download objects (>20 MB) to cache 1 MB chunks cleanly.
