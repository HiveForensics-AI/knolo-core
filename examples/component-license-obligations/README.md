# Component licence obligations pack

A Knowledge Pack for the question that arrives with every dependency review:
**what does this licence require of us, given how we ship it?**

Agents answer this badly in a predictable way. They read the licence and skip
the use mode, so an MIT component gets described as a source-release problem and
an AGPL component in a SaaS backend gets waved through. This pack fixes the
order of the questions. It carries a decision procedure, the trigger table that
turns a use mode into an obligation, per-identifier obligations with the mistake
each one attracts, and the combinations that cannot be distributed at all.

```
skills/component-license-obligations/SKILL.md          procedure, rules, trigger table, five worked examples
skills/component-license-obligations/obligations.md    obligations per SPDX identifier
skills/component-license-obligations/compatibility.md  which pairs combine, which fail, what to change
license-coverage.test.mjs                              keeps the three documents consistent
receipts/component-license-obligations.receipt.json    exported query receipt bundle
receipts/verified-answer.json                          knolo-verified-answer-v1 for that bundle
verify.mjs                                             rebuild, pin check, receipt verify and cite
```

## Pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| byteSha256 | `c1a63dc50099ea7274e900c37f934560467d66c9bf431ee498aca24695855d0b`        |
| stateRoot  | `sha256-2633267442c802d104c055b1e28fbec10331044c20dc697dd8b23187819e1f30` |

The build is deterministic. The three Markdown files produce the same image
bytes on another machine, so the receipt below can be checked against a rebuild
rather than against a file we hand you.

## Check it

```bash
npm install
npm run build
node --test examples/component-license-obligations/license-coverage.test.mjs
node examples/component-license-obligations/verify.mjs
```

`verify.mjs` builds the pack in a temporary home, compares the image hash and
state root with the pin, verifies the shipped bundle, and cites it:

```
image   sha256-c1a63dc50099ea7274e900c37f934560467d66c9bf431ee498aca24695855d0b
state   sha256-2633267442c802d104c055b1e28fbec10331044c20dc697dd8b23187819e1f30
bundle  sha256-2ffcf88bfcdb32d44ae0aa5defd064bda0f55721e4f4a37b7fa563ba05b88805
receipt verify and cite: ok
```

The verify report for the shipped bundle:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_22b53f8a1131411cb5ec5a02",
  "byteSha256": "c1a63dc50099ea7274e900c37f934560467d66c9bf431ee498aca24695855d0b",
  "stateRoot": "sha256-2633267442c802d104c055b1e28fbec10331044c20dc697dd8b23187819e1f30",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`license-coverage.test.mjs` is a drift guard, not a licence checker: every
identifier the pack explains has to be reachable from `SKILL.md`, every example
has to name one of them, and the trigger table has to keep its use-mode rows and
licence-family columns. Delete a row and the test fails.

## Use it

```bash
mkdir -p ~/skills ~/managed-skills
cp -r examples/component-license-obligations/skills/component-license-obligations ~/skills/
node packages/box/bin/knolo-box.mjs init \
  --config ~/box.config.json --skills ~/skills --managed-skills ~/managed-skills
node packages/box/bin/knolo-box.mjs build --config ~/box.config.json
node packages/mcp/bin/knolo-mcp.mjs --config ~/.knolo/box/knolo-mcp.json
```

A host that asks the bundled question through `knolo_search` gets the procedure
and a receipt id:

> Does shipping an MIT dependency require releasing our source?

The pack answers with the notice duty, names distribution as the trigger, and
says in the same place that no source release is required. Ask it about an
`AGPL-3.0-only` component behind a public API and the answer changes, because
the use mode changes.

## What this pack does not do

It does not give legal advice, and it does not decide fair use. Compatibility
statements follow the licence texts and the FSF's published position; a project
with real exposure should confirm with counsel before a release. A receipt
proves the pack was used. It does not prove the answer is law.

---

## License

Apache-2.0
