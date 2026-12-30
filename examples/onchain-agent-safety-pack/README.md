# On-Chain Agent Safety Pack

An original Apache-2.0 Knowledge Pack for AI agents that operate
wallets, and the humans who supervise them. Four focused skills cover
the checks that decide whether on-chain work is safe and worthwhile
before, during, and after signing:

- `eligibility-and-payout-gate` — verify an opportunity is open,
  eligible, and actually payable before registering or building:
  region and role gates, funding requirements, paid places versus
  headline pools, points versus money, payout rails, launch age, the
  exact earning mechanism, and account-credibility review.
- `signing-safety-rails` — secrets never move through the agent,
  simulate before broadcast, one-line preview and human confirmation
  before signing, exact-amount approvals instead of unlimited ones,
  testnet by default, no blind signing, and session hygiene.
- `landing-verification` — signed is not landed: verify from balance,
  activity, tickets, or explorer state before counting or retrying;
  attribute credit honestly, including unattributed deltas; read live
  prices instead of UI placeholders; separate recoverable from sunk
  spend.
- `scam-and-claim-triage` — unsolicited claim messages are scams until
  proven official, trace the full cost behind "free", check pair,
  liquidity, and volume before a free mint, treat aggregators as leads
  rather than sources, and price non-escrowed payout risk.

The pack is a safety and verification runbook drawn from operating
experience. It does not name specific projects as targets, does not
teach bypassing anti-sybil, captcha, or platform automation rules, and
does not replace a project's official rules, a platform's terms, or
human judgment about a specific transaction. Where official rules
exist, they override this pack.

No secrets, private data, hosted vector database, model calls, or
remote query service are used. The build and receipt verification are
local.

## Verified image pin

- `skills.v5` SHA-256: `64940d26159d56dd821d86184bf373511b12a0f0a6dd966d9010620f8c1a2d34`
- `stateRoot`: `sha256-5f2db7d8fa565f6639f18a247a513778888a683b03f71fa3e171bfb228bdbc78`

The same pin is recorded in `verification/pins.json`; the packed bytes
are `verification/skills.v5`. After editing any skill, rebuild the
image and update these two values from `pins.json`; `verify.mjs`
checks that README and image pins agree.

## Rebuild and verify

From repository root, with Node.js 20+ and npm workspace dependencies
installed:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/onchain-agent-safety-pack/build.mjs
node examples/onchain-agent-safety-pack/verify.mjs
```

The build creates `verification/skills.v5`, pins, policy, and export
report. The verification script starts the real local `@knolo/mcp`
stdio server with the pinned image, runs `knolo_search` for "signing
safety simulation approval exact amount", exports the server-written
audit receipt with `knolo receipt export --config`, verifies it with
`knolo receipt verify`, cites it with `knolo receipt cite`, and
confirms that changing the bundle's image digest is rejected as an
integrity mismatch. It checks that the live receipt and verification
report match the pinned image. No query is fabricated or sent to a
hosted service. Fresh receipt and report files are written only under
an OS temporary directory, so CI does not rewrite the checkout. A
receipt proves integrity/replay against the pin, not that any safety
advice fits a specific transaction. A sample receipt and its verify,
cite, and tampered reports are committed under `verification/` for
inspection.

Direct verify/cite:

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/onchain-agent-safety-pack/verification/search.receipt.json \
  --pack examples/onchain-agent-safety-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite \
  examples/onchain-agent-safety-pack/verification/search.receipt.json \
  --pack examples/onchain-agent-safety-pack/verification/skills.v5
```

## License and disclosure

Pack content is original and licensed Apache-2.0; see `LICENSE` and
`NOTICE.md`. Prepared with AI assistance from the contributor's
operating experience running supervised wallet workflows; the human
contributor reviews the content and approves publication under
Apache-2.0 before submission.
