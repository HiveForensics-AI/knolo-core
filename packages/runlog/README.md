# `@knolo/runlog`

Deterministic, append-only, hash-chained audit logs (`knolo-runlog-v1`) for AI
agent runs built on `@knolo/core` `canonicalCbor` and `digestDomain`.

A run log records what an agent observed and executed — steps, model calls,
pre-execution tool calls and tool results, Knowledge Image retrievals, approvals,
and the final run seal. Verification checks canonical digests, field
commitments, and hash-chain links; it does not rerun a model and does not prove
that an answer is true.

## Quickstart

```ts
import { startRunLog, verifyRunLogJsonl } from '@knolo/runlog';

const encoder = new TextEncoder();
const run = await startRunLog({
  dir: './audit/runs',
  agentId: 'support-agent',
  agentVersion: '1.0.0',
  input: { ticketId: 'T-1042', question: 'What is our refund window?' },
});

const stepId = await run.step({});
await run.retrieval({
  stepId,
  receiptId: 'qr_0123456789abcdef01234567',
  receiptDigest:
    'sha256-1111111111111111111111111111111111111111111111111111111111111111',
  receiptType: 'openclaw-knolo-query-v1',
  packDigest:
    '2222222222222222222222222222222222222222222222222222222222222222',
  packDigestType: 'image-bytes',
  stateRoot:
    'sha256-3333333333333333333333333333333333333333333333333333333333333333',
});
await run.modelCall({
  stepId,
  provider: 'local-openai',
  modelId: 'llama3.2',
  params: { temperature: '0.2', maxTokens: 256 },
  prompt: encoder.encode('Question: What is our refund window?'),
  response: encoder.encode('Enterprise refunds are available within 30 days.'),
  usage: { input: 24, output: 12 },
  finishReason: 'stop',
});
await run.completeStep({ stepId });
const seal = await run.complete({
  answer: 'Enterprise refunds are available within 30 days.',
  status: 'ok',
  retrievalSeqs: [2],
});
```

See the [Run log guide](../../docs/guides/runlog.md) and schema
[`knolo-runlog-v1.schema.json`](../../schemas/runlog/knolo-runlog-v1.schema.json).

## License

Apache-2.0
