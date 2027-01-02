# RFC 5545 iCalendar RRULE, EXDATE & DST Recurrence Traps Pack

An original Apache-2.0 Knowledge Image and deterministic reference oracle for AI
coding agents implementing, auditing, or migrating recurring calendar schedules
under RFC 5545. It covers five common calendar recurrence bugs:

1. DST wall-clock transitions: nonexistent spring-forward wall times and
   ambiguous fall-back wall times (`America/New_York` first-occurrence rule per
   RFC 5545 Section 3.3.5).
2. `UNTIL` and `COUNT` exclusivity and value-type parity: mutual exclusion,
   inclusive `<= UNTIL` semantics, and UTC `Z` vs `VALUE=DATE` vs floating
   `DTSTART` matching.
3. `BYMONTHDAY` silent skipping and `BYSETPOS` month-end patterns: why
   `BYMONTHDAY=31` generates only 7 dates/year instead of 12, and safe
   `BYMONTHDAY=-1` / `BYSETPOS=-1` alternatives.
4. `EXDATE` and `RECURRENCE-ID` identity and drift: value-type mismatches,
   floating-vs-zoned drift, orphaned exceptions on master `DTSTART` edits, and
   `RANGE=THISANDFUTURE` interoperability pitfalls.
5. `WKST` week-start boundaries and biweekly `INTERVAL` drift: why RFC 5545
   defaults to `WKST=MO` (not `SU`) and how `FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO`
   diverges between `WKST=MO` and `WKST=SU`.

All notes and the deterministic reference oracle (`oracle.mjs`) were authored
from scratch under Apache-2.0 with zero private data, zero secrets, and zero
hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `69042d84a7ba4b783a5aac4fa802dc330dbf6ea77bc9238742859ddabe97c6da`        |
| State   | `sha256-0360e79158abf898a08ee6b9e6697e04219f8005811c494c9590f0adaa8736bc` |
| Bytes   | 23,095                                                                    |
| Chunks  | 15                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json`,
`verification/export-report.json` (`0` publish findings), and the caller-redacted
portable receipt bundle `verification/search.receipt.json`.

## Contents

| Skill                          | What it covers                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `dst-wall-clock-transitions`   | Spring-forward gaps, fall-back overlaps, first-occurrence rule, `tzdata` drift  |
| `until-and-count-exclusivity`  | `COUNT`/`UNTIL` mutual exclusion, UTC vs floating vs `DATE` parity, `<= UNTIL`  |
| `bymonthday-and-bysetpos`      | Silent skipping on `BYMONTHDAY=29/30/31`, `BYMONTHDAY=-1`, `BYSETPOS=-1`        |
| `exdate-and-recurrence-id`     | Value-type/TZID matching, orphaned exceptions after edits, `THISANDFUTURE` risk |
| `wkst-and-interval-boundaries` | RFC 5545 `WKST=MO` default, biweekly `SU,MO` divergence, `DTSTART` anchoring    |

## Rebuild, run the oracle, and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/icalendar-rrule-dst-pack/oracle.test.mjs
node examples/icalendar-rrule-dst-pack/build.mjs
node examples/icalendar-rrule-dst-pack/verify.mjs
```

- `oracle.test.mjs` verifies the mathematical DST, `BYMONTHDAY`, `WKST`, and
  RFC 5545 linter invariants offline using Node's built-in IANA `Intl` engine.
- `build.mjs` deterministically rebuilds `verification/skills.v5` via
  `knolo-box`, runs `knolo verify` and `knolo-box export --license Apache-2.0`,
  and exports the redacted `verification/search.receipt.json`.
- `verify.mjs` checks `verification/skills.v5` pins and publish safety (`0`
  findings), queries all 5 skills under `box:reader`, verifies and cites
  `verification/search.receipt.json`, drives workspace `@knolo/mcp` over stdio
  against `verification/skills.v5` to produce and verify a live `qr_` receipt,
  and asserts that both a mutated receipt bundle and a 1-byte tampered image
  fail closed.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/icalendar-rrule-dst-pack/verification/search.receipt.json \
  --pack examples/icalendar-rrule-dst-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_5545a1b2c3d4e5f60718293a",
  "byteSha256": "69042d84a7ba4b783a5aac4fa802dc330dbf6ea77bc9238742859ddabe97c6da",
  "stateRoot": "sha256-0360e79158abf898a08ee6b9e6697e04219f8005811c494c9590f0adaa8736bc",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/icalendar-rrule-dst-pack/verification/search.receipt.json \
  --pack examples/icalendar-rrule-dst-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-1644c8dfb2f798158a146a443da1fdb00acfc1e71bac538c2934218f3b271851",
  "pack": {
    "byteSha256": "69042d84a7ba4b783a5aac4fa802dc330dbf6ea77bc9238742859ddabe97c6da",
    "stateRoot": "sha256-0360e79158abf898a08ee6b9e6697e04219f8005811c494c9590f0adaa8736bc"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0
