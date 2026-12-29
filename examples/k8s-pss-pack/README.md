# Kubernetes Pod Security Standards Knowledge Pack

A reusable, open Knowledge Pack about Kubernetes Pod Security Standards and Pod
Security Admission: the privileged/baseline/restricted profiles, enforce/audit/warn
modes, a hardened pod manifest with common rejection fixes, and a rollout with
exceptions and complementary controls. Written as original summaries.

- **License:** Apache-2.0
- **Pack:** `verification/knowledge.v5` (V5 Knowledge Image)
- **Pin:** `sha256` `443ff6b883cdbe6ab9e25c424770d0c1520c24149e477fa967c10b1d544b314a`
- **stateRoot:** `sha256-41beda115acc3ceb3dfe1e6ff3c159148e9e54b654d2b21f85a5d0529400641d`

## Sources

| File | Topic |
| --- | --- |
| [`sources/k8s-pod-security-standards.md`](sources/k8s-pod-security-standards.md) | Profiles, modes, baseline and restricted controls |
| [`sources/k8s-restricted-hardening.md`](sources/k8s-restricted-hardening.md) | Minimal pod, rejection messages, practical notes |
| [`sources/k8s-psa-rollout.md`](sources/k8s-psa-rollout.md) | Rollout order, exceptions, interactions, verification |

## Build

From the repository root, after `npm run build --workspace @knolo/core`:

```bash
node examples/k8s-pss-pack/build.mjs
```

It writes `verification/knowledge.v5` and refreshes `verification/pins.json`.

## Verify a query with a portable receipt

```bash
node examples/k8s-pss-pack/verify.mjs
```

The script mounts the pinned image, checks the pin, queries
`FROM chunk SEARCH "namespace" LIMIT 5`, evaluates `verification/policy.json`,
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
  "byteSha256": "443ff6b883cdbe6ab9e25c424770d0c1520c24149e477fa967c10b1d544b314a",
  "stateRoot": "sha256-41beda115acc3ceb3dfe1e6ff3c159148e9e54b654d2b21f85a5d0529400641d",
  "bundleSha256": "sha256-2ff1766af4a4230f341c54ce529b3f4279e2003960c1b600dde14264acc92396",
  "verifyOk": true,
  "tamperedRejected": true
}
```

A receipt is an integrity check. It does not mean a claim is proven.
