# @knolo/runlog

`@knolo/runlog` writes a deterministic, append-only audit log for one agent
run. `@knolo/runlog@0.1.0` is not published. It depends on `@knolo/core`
`^6.2.3`. The license is Apache-2.0. Engines ask for Node.js 20 or newer.

Each line is a `knolo-runlog-v1` entry. The entry digest is
`digestDomain('runlog-entry', canonicalCbor(entryWithoutEntryDigest))`.
The run root is the final `entryDigest`. Sensitive contents are stored as
salted field commitments so a later redaction does not change those digests.

```js
import { startRunLog } from '@knolo/runlog';

const run = await startRunLog({
  dir: './run',
  agentId: 'support-agent',
  input: { task: 'refund policy' },
  policyDigest: 'sha256-' + '00'.repeat(32),
});
const stepId = await run.step();
await run.complete({
  answer: 'Refunds are available within 30 days.',
  status: 'ok',
  retrievalSeqs: [],
});
```

Verify a written log with `verifyRunLog` or `knolo verify-run`. Redact
sensitive fields with `redactRunLog` or `knolo run redact`. Seal a run
with `signRunCheckpoint` or `knolo run seal`. Export and report with
`exportRunLog`, `renderRunReport`, `knolo run export`, and `knolo run
report`. A run log is an integrity check. It does not mean a claim is
proven. See [Run log](../../docs/guides/runlog.md).
