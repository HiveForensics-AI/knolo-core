# Mail Authentication (SPF / DKIM / DMARC) Decision Pack

An original Apache-2.0 Knowledge Image for AI agents that write, audit, or
debug email authentication DNS records and receiving mail filters. It turns
the normative rules of DMARC (RFC 7489), SPF (RFC 7208), and DKIM (RFC 6376)
interactions into checkable statements with section citations, and pairs
them with an independent deterministic scenario oracle (`checker.py`) that
exercises the boundary cases agents most often get wrong.

All five skill notes were authored from scratch under Apache-2.0 with zero
private data, zero secrets, and zero third-party text beyond short normative
tag names and cited section numbers.

## Pin

| Field        | Value                                                                     |
| ------------ | ------------------------------------------------------------------------- |
| Scope        | `skills`                                                                  |
| SHA-256      | `54a1fa6ef6c287ed40159d4e25843f65bc4a96246c42ee612adf08bc53d3199d`        |
| State root   | `sha256-dc7cc0b7974cc754674aef8b22f71979c43c6eadea11066a00b6bec434814364` |
| Bytes        | `38194`                                                                   |
| Chunks       | `24`                                                                      |
| License      | Apache-2.0                                                                |
| Box findings | `[]` (clean export scan; `verification/export-report.json`)               |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`. Rebuilding from the five committed
`skills/*/SKILL.md` files reproduces the exact same image `sha256` and
`stateRoot` (verified across two clean rebuilds; `pins.json` `builtAt` is the
export timestamp).

## Contents

| Skill (`skills/.../SKILL.md`) | Normative scope                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `identity-and-alignment`      | Header `From` domain extraction (not `Return-Path`), single-domain requirement, PSL-based organizational domain vs. naive last-two-labels, `adkim`/`aspf` relaxed vs. strict, only `pass` results align                              |
| `dmarc-evaluation`            | Aligned-pass rule (aligned SPF pass OR aligned DKIM pass), record discovery at `_dmarc`, multiple-record error state, organizational-domain fallback, `sp` vs. `p` precedence, `pct` default and deterministic `roll` bucket model   |
| `dmarc-disposition`           | `none`/`quarantine`/`reject` dispositions, `no DMARC record` vs. published `p=none`, `pct` applies only to failing mail, external `rua` destination authorization query `<record-domain>._report._dmarc.<dest>`                      |
| `spf-evaluation`              | Exactly one `v=spf1` record (0 -> `none`, >1 -> `permerror`), qualifier mapping (`+ - ~ ?`), `include` non-pass continuation vs. error propagation, 10 DNS-causing term limit & 2 void-lookup limit, `redirect` after mechanism loop |
| `dkim-and-mail-flows`         | `d=` domain vs. `s=`/`i=` tags, only cryptographic `pass` counts, multiple DKIM signatures with partial failure, ESP bounce-domain misdiagnosis, forwarding and mailing-list body rewrites                                           |

## Independent scenario oracle (`checker.py`)

`checker.py` is a clean-room Python standard-library implementation of the
decision rules above (no DNS, no network, no model call). It asserts exact
expected outcomes on **28 deterministic cases** — 17 DMARC alignment,
policy-selection, `pct` boundary, `sp`/`p`, multi-From, multi-signature, and
external-`rua` scenarios plus 11 SPF record/lookup-term/void-limit and
PSL-organizational-domain checks — and writes `verification/oracle-results.json`.

It also guards real boundary traps that catch naive implementations, such as
the `.co.uk` naive last-two-label trap (`mail.example.co.uk` vs. `evil.co.uk`
naively share `co.uk` but have different PSL organizational domains) and
`pct` roll boundary `49` vs. `50` at `pct=50`.

The oracle checks rule logic independently of Knolo; Knolo receipts below
verify retrieval integrity against the pinned image (they do not prove that
an agent's prose claim is externally true).

## Verified receipt workflow

`node examples/mail-auth-dmarc-pack/verify.mjs` mounts `verification/skills.v5`,
checks its pin, queries it (`FROM chunk SEARCH "dmarc" LIMIT 5` — observed
allowed hits: `5`), exports a redacted receipt bundle
(`verification/search.receipt.json`), and runs the real CLI commands:

- `knolo receipt verify` -> `verification/search.verify.json` (`ok: true`,
  `integrity: "record-and-replay"`, `redactedCaller: true`)
- `knolo receipt cite` -> `verification/search.cite.json`
  (`version: "knolo-verified-answer-v1"`, `bundleSha256`:
  `sha256-c05e5bff3ad42484754b7b95678c78f68d47e68cca8e6c832f5d363740f89bab`)
- Tamper check (mutating replayed plan terms in a copy of the bundle) exits
  non-zero and is recorded in `verification/search.verify-tampered.json`.

A receipt verifies that retrieved bytes match the pinned image and the
recorded query plan replays. It does not prove external truth of RFC claims.
`SATISFIED` where used elsewhere in Knolo means evidence requirements were
met, not that a claim is proven.

## Reproduce

Prerequisites: workspace packages built (`npm run build --workspace @knolo/core`,
`npm run build --workspace @knolo/box`, `npm run build --workspace @knolo/cli`)
and Python 3.10+ for the oracle.

```bash
# 1. Rebuild the V5 image and box export into verification/
node examples/mail-auth-dmarc-pack/build.mjs

# 2. Run the 28-case independent oracle
python examples/mail-auth-dmarc-pack/checker.py

# 3. Run pin, receipt export/verify/cite, and tamper checks
node examples/mail-auth-dmarc-pack/verify.mjs
```

Run against workspace `packages/cli/bin/knolo.mjs` and
`packages/box/bin/knolo-box.mjs` (no registry fetch inside the scripts).

## Mount with `@knolo/mcp`

Point a mount entry in your `knolo-mcp.json` at `verification/skills.v5` and
`verification/policy.json` using `sha256` and `stateRoot` from
`verification/pins.json` (`scopes.skills`), with `principal: "box:reader"`
and a matching `agents` list. The policy is default-deny, allowing only
`query` and `read` on `kind: "chunk"` for `box:reader`.

## Limitations and scope

- These notes are normative summaries of RFC 7489, RFC 7208, and RFC 6376
  interactions. They cite governing sections; consult the RFC text for edge
  conditions not modeled here (e.g., full ABNF grammar, macro expansion in
  SPF mechanisms, DNSSEC-specific behaviors).
- Organizational-domain checks require a real Public Suffix List resolver
  in production; `checker.py` uses an explicit small test PSL table so runs
  are deterministic and offline.
- This pack performs no DNS queries and verifies no live signatures. It
  helps an agent apply rules to supplied verification facts and review
  configuration text accurately.

AI disclosure: AI agent authored the five skill notes, oracle, scripts, and
tests on behalf of @DigitalDystopia-369, and executed all builds and checks
locally. Apache-2.0.
