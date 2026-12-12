# Kubernetes Production Incident Runbook Pack

An original Apache-2.0 Knowledge Image for SREs and on-call AI agents triaging
production Kubernetes failures offline. It covers six recurring cluster
incident classes: `OOMKilled` (`137`) under cgroup v2 working-set limits,
`CrashLoopBackOff` and exit-code triage, probe loops and `PodDisruptionBudget`
rollout deadlocks, `FailedScheduling` and node-pressure eviction, CoreDNS
`ndots:5` and `NetworkPolicy` DNS failures, and `ReadWriteOnce` `Multi-Attach`
plus `StatefulSet` rollout stalls.

All runbooks were authored from scratch under Apache-2.0 with no private
cluster data, no credentials or secrets, and no hosted services.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `a3c7e5d549671d9308f65527e5b9e0d5d91c0a89b4598df761105306860ec772`        |
| State   | `sha256-034d1355439abdc56f0548a635475baecf503caf9752d9a41c3059cd74d82429` |
| Bytes   | 62,473                                                                    |
| Chunks  | 44                                                                        |
| License | Apache-2.0                                                                |

The committed V5 image is `verification/skills.v5`, pinned in
[verification/pins.json](verification/pins.json) alongside
[verification/policy.json](verification/policy.json) and
[verification/export-report.json](verification/export-report.json) (`ok: true`,
zero publish findings). Rebuilding from `skills/` with LF line endings produces
byte-for-byte identical V5 output.

## Contents

| Runbook skill                                                                          | What it covers                                                                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [01-oomkilled-exit-137](skills/01-oomkilled-exit-137/SKILL.md)                         | cgroup v2 `memory.max`, RSS vs working set vs page cache, `terminationMessagePolicy`, JVM and Node.js headroom     |
| [02-crashloopbackoff-triage](skills/02-crashloopbackoff-triage/SKILL.md)               | Exit codes `1`/`126`/`127`/`137`/`139`/`143`, `--previous` logs, `initContainers`, ConfigMap/Secret mount errors   |
| [03-probes-and-rollout-deadlocks](skills/03-probes-and-rollout-deadlocks/SKILL.md)     | Liveness vs readiness vs startup probes, `preStop` drain race, `PodDisruptionBudget` locks, `ResourceQuota` stalls |
| [04-scheduling-and-eviction](skills/04-scheduling-and-eviction/SKILL.md)               | `FailedScheduling` predicates, taints/tolerations, `topologySpreadConstraints`, `ephemeral-storage` eviction, QoS  |
| [05-dns-and-networkpolicy-triage](skills/05-dns-and-networkpolicy-triage/SKILL.md)     | `ndots:5` CoreDNS amplification, `conntrack`, default-deny egress `NetworkPolicy` UDP/TCP `53`, `EndpointSlice`    |
| [06-storage-and-statefulset-triage](skills/06-storage-and-statefulset-triage/SKILL.md) | `WaitForFirstConsumer` PVCs, `ReadWriteOnce` `Multi-Attach`, `StatefulSet` `OrderedReady` stalls, safe fencing     |

## Rebuild and verify offline

From the repository root, after installing dependencies and building the
workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/kubernetes-incident-runbook-pack/build.mjs
node examples/kubernetes-incident-runbook-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` inside an isolated temporary publisher
home and normalizes `verification/export-report.json` to keep paths relative.

`smoke.mjs` runs completely offline without modifying committed files under
`verification/`:

1. Builds `skills/` twice into isolated temporary directories and asserts both
   builds are byte-identical to `verification/skills.v5` and `verification/pins.json`.
2. Mounts `verification/skills.v5` over stdio `@knolo/mcp`, calls
   `knolo_status`, `knolo_verify`, `knolo_search` across all six runbooks,
   `knolo_get` on the top hit, and an ungrounded out-of-scope query asserting
   zero hits (`match: "none"`).
3. Exports redacted `knolo-receipt-bundle-v1` bundles for both the grounded and
   ungrounded queries via `knolo receipt export --redact`, then verifies and
   cites them via `knolo receipt verify`, `knolo receipt cite`, `@knolo/core`
   (`verifyKnoloReceiptBundleV1`), and `@knolo/tools` (`citeReceiptBundle`).
4. Replays and verifies the committed receipts in `verification/`.
5. Asserts fail-closed rejection on three tamper vectors: a 1-byte flip in a
   copy of `skills.v5`, a mutated query plan inside the receipt bundle, and a
   mismatched `rawBundle` payload passed to `citeReceiptBundle`.

## Direct CLI verification output

Verify the committed redacted query receipt
(`query: "working set cgroup terminationMessagePolicy"`):

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/kubernetes-incident-runbook-pack/verification/search.receipt.json \
  --pack examples/kubernetes-incident-runbook-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_dcf8d2fcf0c94c799a136340",
  "byteSha256": "a3c7e5d549671d9308f65527e5b9e0d5d91c0a89b4598df761105306860ec772",
  "stateRoot": "sha256-034d1355439abdc56f0548a635475baecf503caf9752d9a41c3059cd74d82429",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Cite the verified bundle into a `knolo-verified-answer-v1` object:

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/kubernetes-incident-runbook-pack/verification/search.receipt.json \
  --pack examples/kubernetes-incident-runbook-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-3dc0239b4695d7af9899b3b65617de01a17963785551c3684970d68d2dc119d9",
  "pack": {
    "byteSha256": "a3c7e5d549671d9308f65527e5b9e0d5d91c0a89b4598df761105306860ec772",
    "stateRoot": "sha256-034d1355439abdc56f0548a635475baecf503caf9752d9a41c3059cd74d82429"
  }
}
```

Verify the committed ungrounded zero-hit receipt
(`query: "GraphQL Apollo federation subgraph"`, `hitCount: 0`, `match: "none"`):

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/kubernetes-incident-runbook-pack/verification/ungrounded.receipt.json \
  --pack examples/kubernetes-incident-runbook-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_7476c639606a4f0dbb297f44",
  "byteSha256": "a3c7e5d549671d9308f65527e5b9e0d5d91c0a89b4598df761105306860ec772",
  "stateRoot": "sha256-034d1355439abdc56f0548a635475baecf503caf9752d9a41c3059cd74d82429",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

Flipping one byte in a copy of `verification/skills.v5` is rejected
([verification/search.verify-tampered.json](verification/search.verify-tampered.json)):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## Related guides

- [Pack, share, and mount](../../docs/guides/pack-share-mount.md)
- [Portable receipt bundles](../../docs/guides/receipt-bundle.md)
- [Verified answers](../../docs/guides/verified-answer.md)

## License

Apache-2.0. The pack contains only original synthetic Kubernetes runbook notes;
no memory, transcripts, credentials, or private operational data.
`knolo-box export` reported zero findings for the exported `skills` scope.
