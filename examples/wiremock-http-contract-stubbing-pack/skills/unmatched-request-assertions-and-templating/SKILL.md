---
name: unmatched-request-assertions-and-templating
description: Assert zero unmatched requests after every suite and scope WireMock response templating safely.
---
# Unmatched-Request Hygiene & Safe Response Templating

## Operational Guidance
- Assert zero unmatched requests (GET /__admin/requests/unmatched) and exact invocation counts (verify) at the end of every integration suite so unintended duplicate API calls or silent 404 fallbacks are caught early.
- Enable --local-response-templating rather than global templating whenever echoing request IDs or timestamps so untrusted fixture inputs cannot trigger unexpected template expansion.
