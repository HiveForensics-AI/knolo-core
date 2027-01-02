# Webhook Delivery Security Pack

Someone asks your coding agent to let customers register a webhook URL. A common
answer is to check the address in a custom DNS `lookup`. Node.js never calls that
function when the URL already holds an IP address, so `https://127.0.0.1/` goes
straight to an internal service.

This Knowledge Pack gives an agent five short notes on receiving and sending
webhooks, with code it can use. `verify.mjs` takes the code out of the packed
image and runs it against good and hostile inputs, so what the agent retrieves is
what was tested.

| Note                                                                                     | What it covers                                                                |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [`hmac-raw-body-and-timing`](skills/hmac-raw-body-and-timing/SKILL.md)                   | Verify the signature over the raw bytes, and change secrets without an outage |
| [`replay-window-and-idempotency`](skills/replay-window-and-idempotency/SKILL.md)         | Refuse old requests, and handle duplicates without losing an event in a crash |
| [`outbound-ssrf-and-dns-rebinding`](skills/outbound-ssrf-and-dns-rebinding/SKILL.md)     | Keep customer URLs away from internal services, also when written as IPv6     |
| [`async-ack-and-retry-backpressure`](skills/async-ack-and-retry-backpressure/SKILL.md)   | Answer quickly, and retry without flooding the receiver                       |
| [`payload-limits-and-tenant-binding`](skills/payload-limits-and-tenant-binding/SKILL.md) | Limit the body, and tie each secret to one customer and environment           |

The code is for Node.js 20 or later. It is a starting point: timeouts, storage and
network rules depend on your system.

## Check it

From the repository root:

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/webhook-delivery-security-pack/build.mjs
node examples/webhook-delivery-security-pack/verify.mjs
```

- `build.mjs` builds the image twice in separate folders and stops if they differ.
- `verify.mjs` checks the pin, runs the code in the notes, searches the image over
  `@knolo/mcp`, and verifies and cites the new receipt and the saved one. It also
  checks that a receipt with a changed query is refused.

## Pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Image      | [`verification/skills.v5`](verification/skills.v5), 37,694 bytes          |
| SHA-256    | `bb8bbe3235cae8ce42854d12b5a6c7da3f06f9417618dd5c50e25aa127dee361`        |
| State root | `sha256-26d457b5ff143a39e22d4784b140b70ccec41d0827e01ee373fee430a8ef0e42` |
| Scope      | `skills`                                                                  |
| License    | Apache-2.0                                                                |

## The saved receipt

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/webhook-delivery-security-pack/verification/search.receipt.json \
  --pack examples/webhook-delivery-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_bcf54c0c643542debee12f0e",
  "byteSha256": "bb8bbe3235cae8ce42854d12b5a6c7da3f06f9417618dd5c50e25aa127dee361",
  "stateRoot": "sha256-26d457b5ff143a39e22d4784b140b70ccec41d0827e01ee373fee430a8ef0e42",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`receipt cite` with the same arguments gives:

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-adbe12bc6ee9e7ffa6e7cf5605a119827a6c81cd80a435c6c90f9d83c3b48fb4",
  "pack": {
    "byteSha256": "bb8bbe3235cae8ce42854d12b5a6c7da3f06f9417618dd5c50e25aa127dee361",
    "stateRoot": "sha256-26d457b5ff143a39e22d4784b140b70ccec41d0827e01ee373fee430a8ef0e42"
  }
}
```

A receipt shows which note was read. It doesn't show that the advice is right.
