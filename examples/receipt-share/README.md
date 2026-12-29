# Search to share: a redacted receipt walkthrough

You ran a search on your own machine. Someone else asks: what did you ask,
and what did the image answer? A query receipt is the shareable proof of
that one search. This walkthrough exports it, redacts the part that names
you, and verifies the redacted copy — then shows why the question itself
cannot be hidden.

> **Warning: if the question is private, do not share the receipt.**
> Redaction removes the caller. It never removes the question. The search
> terms live in the query plan, and the plan is part of the proof: a bundle
> whose plan was rewritten to hide the question fails verification. Share
> a receipt only when you are willing to show what was asked.

The bundle format is [Portable receipt bundle](../../docs/guides/receipt-bundle.md).
This example complements that guide with the share path end to end. The
offline smoke runs every step below:

```bash
node --test examples/receipt-share/smoke.mjs
```

Build `@knolo/core`, `@knolo/mcp`, and `@knolo/cli` first. The smoke does
not call a model and does not contact a registry.

## 1. Search locally

Any host works. The smoke starts `packages/mcp/bin/knolo-mcp.mjs` with a
fixture config from `examples/google_adk_python/prepare-fixture.mjs` and
calls `knolo_search` once:

```bash
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
```

The search returns a receipt id (`qr_…`) and writes the
`openclaw-knolo-query-v1` record into the config's audit directory. That
record names the caller (`agentId` and `sessionId` of the MCP client),
the query text, and the query result.

## 2. Export the receipt twice

```bash
knolo receipt export qr_… --config "$config" --out plain.bundle.json
knolo receipt export qr_… --config "$config" --redact --out redacted.bundle.json
```

The plain bundle carries `receipt.caller` and `receipt.recordDigest`.
The redacted bundle omits both, sets `redacted` to `{ "caller": true }`,
and keeps `receipt.query` and the full query plan. The original digest
covered the caller, so the redacted copy drops the digest instead of
inventing a new one.

## 3. Verify the redacted bundle

```bash
knolo receipt verify redacted.bundle.json --pack ./support.v5
```

Verify replays the query result and the authorization decision against
the pinned image. The redacted bundle passes with `redactedCaller: true`
and `decision: "allow"`. The recipient needs the bundle and the image —
no account, no registry, no local receipt id.

## 4. Hiding the question fails closed

Edit the redacted bundle so the plan asks something else — the smoke
rewrites the plan terms to `monthly plans` and the displayed query to
match — and verify again:

```bash
knolo receipt verify tampered.bundle.json --pack ./support.v5
# knolo: Receipt bundle query result mismatch: V5 query result root mismatch.
```

The replay runs the plan the bundle actually carries. A plan that asks a
different question produces a different result root, and verify rejects
the bundle. That is the point: a shared receipt can hide who asked, but
it cannot lie about what was asked.

A receipt is an integrity check. It does not mean a claim is proven.

---

## License

Apache-2.0
