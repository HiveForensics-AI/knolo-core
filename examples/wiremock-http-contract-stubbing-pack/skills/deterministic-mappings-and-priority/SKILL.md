---
name: deterministic-mappings-and-priority
description: Author strict WireMock request matchers with explicit priority ordering and versioned JSON mappings.
---
# Strict Request Matchers, Priority Ordering & Versioned Mappings

## Operational Guidance
- Match HTTP method, path, required headers, and JSON body patterns (equalToJson / matchesJsonPath) explicitly in WireMock stubs so accidental client contract drift fails tests immediately instead of matching a loose wildcard.
- Assign explicit priority values whenever generic fallback stubs coexist with specific edge-case stubs, and store mappings under version control alongside OpenAPI specs.
