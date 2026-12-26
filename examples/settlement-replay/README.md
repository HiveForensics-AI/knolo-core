# Settlement replay

Two cases both end with 800 cents in the bank. A refund paired with cancellation leaves nothing due. A returned transfer with the award still intact leaves another 300 cents due. An agent can retrieve each explanation and check the arithmetic separately.

This example contains seven invented, single-award ledgers in USD cents. Each row in `cases.json` holds a case name, a rule, events and the expected pair of net settled cash and remaining amount due. Within a ledger a repeated event ID must carry the same event and amount. Partial deposits can have equal values and distinct IDs. The ledger rejects conflicting duplicates, fractional cents, unknown events, negative cash and unallocated overpayments. A cancellation and refund may be recorded in either order in the same batch when cash covers the refund.

## Verify the supplied image

Use Node.js 22 and npm. Run from this directory.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run rebuild
```

Only dependency installation needs network access. The test replays the ledger and all duplicate events, checks five invalid inputs, checks the image digest against `out/pin.json`, then runs receipt verification and citation against that image for all seven bundles. Both outputs must match the saved files byte for byte.

Rebuild uses a fresh temporary home and just the supplied cases. It creates one skill per case and runs knolo-box, mounts the V5 image with the MCP server over stdio, and requests seven distinct phrases plus one empty-result control. Each hit must include the expected case and both amounts. The CLI exports redacted query receipts and verifies them. Temporary files are removed when the command finishes. The supplied output stays intact.

## Inspect one case

```sh
./node_modules/.bin/knolo receipt verify out/bankreturn.json --pack out/skills.v5
./node_modules/.bin/knolo receipt cite out/bankreturn.json --pack out/skills.v5
```

Compare `out/bankreturn.cite.txt` with `out/refundposted.cite.txt` and the matching events in `cases.json`. The receipts establish which records a query returned against this pinned image. Arithmetic is checked by the separate ledger replay. No real payments, account records, or personal transcripts enter the example.

## Image pin and license

- SHA-256 `3355c922e75fbeacf0990d93891ede1cede3f4511741a3d2d88152e881831d73`
- State root `sha256-70bf2007909422c54bc90f4556fb29c5e02379cf3912224101e6b8932c41605a`

The cases, code and example outputs are original, AI-assisted work released under the Apache License 2.0. The only source text is in `cases.json`. See [LICENSE](LICENSE).
