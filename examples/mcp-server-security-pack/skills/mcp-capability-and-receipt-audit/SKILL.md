# MCP Capability Scoping and Verifiable Audit Receipts

## Hazard

MCP servers that expose overly broad inputs, accept prototype-polluting keys (`__proto__`, `constructor`), or return unverifiable free-text answers make incident response and compliance review impossible. When an agent cites retrieved guidance, downstream reviewers need deterministic proof of which pinned artifact and policy produced the result without exposing private caller metadata.

## Checklist

1. Validate every tool argument strictly at runtime with fail-closed schemas: reject unknown keys (`additionalProperties: false`), inspect only own properties (`Object.hasOwn`), and bound array lengths, string sizes, and numeric ranges (`Number.isSafeInteger`).
2. Enforce principal-scoped authorization policies (`default: deny`) on every query and read operation so each agent role only accesses its authorized knowledge scopes.
3. Emit deterministic, content-addressed query receipts binding the exact `byteSha256`, `stateRoot`, query plan, authorization decision, and returned byte spans (`knolo receipt export --redact`).
4. Redact caller-identifying metadata (`caller`, host paths, tokens) before exporting shareable receipt bundles, and verify integrity offline with `knolo receipt verify` and `knolo receipt cite`.
5. Keep receipts clearly scoped: a receipt is an integrity check proving which pinned bytes and policy produced a result; it does not mean a claim is proven true.
