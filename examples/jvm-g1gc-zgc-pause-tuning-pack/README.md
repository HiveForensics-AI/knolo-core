# JVM G1GC vs Generational ZGC Heap Sizing, Allocation Stalls & GC Log Triage Pack

An original Apache-2.0 Knowledge Image for Java / Kotlin / Scala backend engineers tuning modern OpenJDK (Java 17/21/25) garbage collection: G1GC vs Generational ZGC selection criteria, container-aware `-XX:MaxRAMPercentage` and metaspace/off-heap OOM boundaries, diagnosing G1 humongous allocations and ZGC allocation stalls, and unified `-Xlog:gc*` log analysis.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `e0fbbebfd3d66cdb4c2df3253bbe640c0bcd7de7b860d1bc178beff5ed8fbf34` |
| State root | `sha256-9414c8246d976706b43528eff15efabc94453d4fb79e2439df0938cd642667d1` |
| Bytes | 14530 |
| Chunks | 10 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `g1gc-vs-generational-zgc` | Choosing between G1GC and Generational ZGC on Java 21+ based on pause vs throughput goals |
| `container-ram-and-offheap-budget` | Sizing -XX:MaxRAMPercentage, DirectByteBuffer/Metaspace caps, and avoiding cgroup OOM |
| `g1-humongous-and-zgc-stalls` | Fixing G1GC Humongous Allocations, To-Space Exhausted, and ZGC Allocation Stalls |
| `unified-gc-logging-and-safepoints` | Unified -Xlog:gc*,safepoint configuration, JFR continuous profiling, and safepoint TTSP |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/jvm-g1gc-zgc-pause-tuning-pack/build.mjs
node examples/jvm-g1gc-zgc-pause-tuning-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/jvm-g1gc-zgc-pause-tuning-pack/verification/search.receipt.json \
  --pack examples/jvm-g1gc-zgc-pause-tuning-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ba87138d8a5d41ef94267d5a",
  "byteSha256": "e0fbbebfd3d66cdb4c2df3253bbe640c0bcd7de7b860d1bc178beff5ed8fbf34",
  "stateRoot": "sha256-9414c8246d976706b43528eff15efabc94453d4fb79e2439df0938cd642667d1",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/jvm-g1gc-zgc-pause-tuning-pack/verification/search.receipt.json \
  --pack examples/jvm-g1gc-zgc-pause-tuning-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-e0613c721ce6c8d9e1fa0236350467c221bf1e2726613e6a3a7874312ead91a6",
  "pack": {
    "byteSha256": "e0fbbebfd3d66cdb4c2df3253bbe640c0bcd7de7b860d1bc178beff5ed8fbf34",
    "stateRoot": "sha256-9414c8246d976706b43528eff15efabc94453d4fb79e2439df0938cd642667d1"
  }
}
```

Tampering with `pack.byteSha256` in a copy of the receipt bundle is rejected (`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. See [`LICENSE`](LICENSE). The pack contains original technical reference notes with zero private data or credentials (`verification/export-report.json` reports zero findings).
