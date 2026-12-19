# WebAuthn Knowledge Pack

A reusable, open Knowledge Pack about WebAuthn Level 2: the registration and
authentication ceremonies, server-side verification, and the security properties and
pitfalls. Written as original summaries, not copied specification text.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `0ddad031c48506ed4471ea83e075b5d7dc2646903d4b63082e06d88aa3cfa02f`
- **stateRoot:** `sha256-0578528fdd9d0de81c6a50cbd435676f3f65598107c855ac4680c499af0aa044`

## Sources

| File | Topic |
| --- | --- |
| [`sources/webauthn-ceremonies.md`](sources/webauthn-ceremonies.md) | Registration/authentication, signed data, passkeys |
| [`sources/webauthn-verification.md`](sources/webauthn-verification.md) | RP verification steps, attestation, parsing |
| [`sources/webauthn-security.md`](sources/webauthn-security.md) | Phishing resistance, RP ID, origin, UV, backup flags, recovery |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/webauthn-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/webauthn-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "credential" LIMIT 5`, evaluates `verification/policy.json`,
synthesizes the audit receipt the MCP server would write, then runs the portable
receipt workflow:

- `knolo receipt export <id> --audit-dir ... --policy ... --redact`
- `knolo receipt verify verification/search.receipt.json --pack verification/knowledge.v5`
- `knolo receipt cite verification/search.receipt.json --pack verification/knowledge.v5`

It also tampers with the replayed query plan and checks that verification fails.
`verification/` holds the exported bundle and the recorded reports.

## Recorded run

```json
{
  "ok": true,
  "byteSha256": "0ddad031c48506ed4471ea83e075b5d7dc2646903d4b63082e06d88aa3cfa02f",
  "stateRoot": "sha256-0578528fdd9d0de81c6a50cbd435676f3f65598107c855ac4680c499af0aa044",
  "bundleSha256": "sha256-6a4e9c3c4fcfb424911d588f42bbd4877782e00a868ea322847d5be651bc3a83",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
