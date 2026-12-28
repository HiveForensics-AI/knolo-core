import { setTimeout as delay } from 'node:timers/promises';
import {
  TaskCancelAPI,
  TaskReportAPI,
  TaskRunAPI,
  TaskValidateAPI,
} from '@flowgram.ai/runtime-js';

const ref = (name) => ({ type: 'ref', content: ['start', name] });
const constant = (content) => ({ type: 'constant', content });
const rule = (key, name, operator, right) => ({
  key,
  value: { left: ref(name), operator, right },
});

// The first matching port wins. A partial hit or two candidates need review
// even when the first object is the one the reviewer previously selected.
const conditions = [
  rule('incomplete', 'match', 'neq', constant('all')),
  rule('ambiguous', 'count', 'neq', constant(1)),
  rule('carry', 'selectedId', 'eq', ref('foundId')),
];
const string = { type: 'string' };
const schema = JSON.stringify({
  nodes: [
    {
      id: 'start',
      type: 'start',
      meta: { position: { x: 0, y: 0 } },
      data: {
        outputs: {
          type: 'object',
          properties: {
            selectedId: string,
            foundId: string,
            count: { type: 'number' },
            match: string,
            receiptId: string,
          },
        },
      },
    },
    {
      id: 'check',
      type: 'condition',
      meta: { position: { x: 400, y: 0 } },
      data: { conditions },
    },
    {
      id: 'end',
      type: 'end',
      meta: { position: { x: 800, y: 0 } },
      data: {
        inputs: { type: 'object', properties: { receiptId: string } },
        inputsValues: { receiptId: ref('receiptId') },
      },
    },
  ],
  // All ports return the receipt. The condition snapshot tells the host
  // whether to read the selected bytes against the new pin.
  edges: [
    { sourceNodeID: 'start', targetNodeID: 'check' },
    ...[...conditions.map(({ key }) => key), 'else'].map((sourcePortID) => ({
      sourceNodeID: 'check',
      sourcePortID,
      targetNodeID: 'end',
    })),
  ],
});

async function decide(inputs) {
  const request = { schema, inputs };
  const check = await TaskValidateAPI(request);
  if (!check.valid)
    throw new Error(check.errors?.join('; ') || 'Invalid citation workflow');
  const task = await TaskRunAPI(request);
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const report = await TaskReportAPI(task);
    if (!report) throw new Error('FlowGram lost the review task');
    if (report.workflowStatus.terminated) {
      const port = report.reports.check?.snapshots[0]?.branch;
      if (report.workflowStatus.status !== 'succeeded' || !port) {
        throw new Error('FlowGram did not finish the citation check');
      }
      return { port, outputs: report.outputs };
    }
    await delay(10);
  }
  await TaskCancelAPI(task);
  throw new Error('FlowGram citation check timed out');
}

// The host supplies both pins, caller and selection. FlowGram logs task
// inputs, so project the search to identifiers, cardinality and match mode.
export async function reviewCitation(service, caller, saved, query) {
  if (
    saved.imageId !== 'previous' ||
    !Number.isInteger(saved.start) ||
    !Number.isInteger(saved.end)
  ) {
    throw new Error('Expected a byte range from the previous mount');
  }
  const old = await service.get(saved, caller);
  if (old.end !== saved.end)
    throw new Error('Saved range exceeds the excerpt limit');
  const {
    hits,
    receipts: [receipt],
  } = await service.search(
    { query, imageIds: ['candidate'], limit: 2 },
    caller
  );
  await service.verifyReceipt(receipt.receiptId);
  const { port, outputs } = await decide({
    selectedId: old.objectId,
    foundId: hits[0]?.objectId ?? '',
    count: hits.length,
    match: receipt.match,
    receiptId: receipt.receiptId,
  });
  if (outputs.receiptId !== receipt.receiptId)
    throw new Error('Unexpected workflow receipt');
  if (port !== 'carry') {
    return {
      receiptId: outputs.receiptId,
      action: port === 'else' ? 'changed' : 'review',
    };
  }

  const { imageId, objectId, stateRoot } = hits[0];
  const citation = {
    imageId,
    objectId,
    stateRoot,
    start: old.start,
    end: old.end,
  };
  const next = await service.get(citation, caller);
  if (next.content !== old.content || next.end !== old.end) {
    throw new Error('The selected range did not round-trip');
  }
  return { receiptId: outputs.receiptId, action: 'carry', citation };
}
