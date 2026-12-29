// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';

// Synthetic agent traces. Only the branch and product become a search query.
const orders = [
  ['P01', 'Birch poster', '15:00', true],
  ['P02', 'Birch poster', '15:01', true],
  ['P03', 'Harbor poster', '14:30', false],
  ['P04', 'Birch sticker', '12:00', true], // partial
  ['P05', 'Grove booklet', '13:30', true], // conflicting cutoffs
  ['P06', 'Willow calendar', '09:00', false], // absent
];
const handbook = [
  'Birch poster: same-day pickup through 15:00 inclusive.',
  'Harbor poster: same-day pickup through 14:00 inclusive.',
  'Grove booklet: same-day pickup through 13:00 inclusive.',
  'Grove booklet: same-day pickup through 14:00 inclusive.',
];
const id = 'print-desk';
const caller = { agentId: 'review' };
const principal = 'desk:reader';
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].map((action) => ({
    action,
    principal,
    kind: 'chunk',
    effect: 'allow',
  })),
};
const read = async (path) => JSON.parse(await readFile(path, 'utf8'));
const save = (path, data) =>
  writeFile(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });

function check(ok, why) {
  if (!ok) throw new Error(why);
}

async function openDesk(dir, create) {
  const image = createKnowledgeImageV5({
    policy,
    objects: handbook.map((text) => ({
      kind: 'chunk',
      bytes: Buffer.from(text),
      meta: { namespace: id },
    })),
  });
  const path = join(dir, 'desk.v5');
  const policyPath = join(dir, 'policy.json');
  const auditDir = join(dir, 'audit');
  if (create) {
    await mkdir(dir);
    await mkdir(auditDir);
    await writeFile(path, image.bytes, { flag: 'wx' });
    await save(policyPath, policy);
  }
  // Derive both pins from the trusted fixture, never from a Label Studio export.
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id,
        path,
        policyPath,
        principal,
        agents: [caller.agentId],
        stateRoot: image.stateRoot,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
      },
    ],
  });
  return { service, auditDir };
}

function suggestion(key, label, root) {
  return {
    model_version: 'desk-v1-' + root,
    result: [
      {
        id: key,
        type: 'choices',
        from_name: 'verdict',
        to_name: 'reply',
        value: { choices: [label] },
      },
    ],
  };
}

// Reconstruct the displayed rule from the recorded object and byte range.
// A partial match for a nearby product must never authorize a pre-label.
async function task({ service, auditDir }, [key, query, time, yes], receiptId) {
  await service.verifyReceipt(receiptId);
  const r = await read(join(auditDir, receiptId + '.json'));
  check(
    r.imageId === id &&
      r.query === query &&
      r.caller.agentId === caller.agentId,
    'Wrong receipt for ' + key
  );
  const data = {
    case_id: key,
    request: query + ' at ' + time + ' local time. Can I pick it up today?',
    answer: yes ? 'Assistant: Yes, today.' : 'Assistant: No, not today.',
    receipt: receiptId,
    state_root: r.stateRoot,
    evidence: 'No matching rule. Check manually.',
  };
  const row = { data, predictions: [] };
  if (r.match === 'none') return row;
  if (r.match !== 'all') {
    data.evidence = 'Only a partial match. Check manually.';
    return row;
  }
  if (r.hitCount !== 1 || r.returned.length !== 1) {
    data.evidence = 'Multiple rules match. Check manually.';
    return row;
  }
  const hit = r.returned[0];
  const { content } = await service.get(
    {
      imageId: id,
      stateRoot: r.stateRoot,
      objectId: hit.objectId,
      start: hit.start,
      end: hit.end,
    },
    caller
  );
  const rule =
    /^([^:]+): same-day pickup through ((?:[01]\d|2[0-3]):[0-5]\d) inclusive\.$/.exec(
      content
    );
  if (!rule || rule[1] !== query) {
    data.evidence =
      'No exact cutoff for this branch and product. Check manually.';
    return row;
  }
  data.evidence = content;
  const agrees = time <= rule[2] === yes;
  row.predictions.push(
    suggestion(key, agrees ? 'Supported' : 'Contradicted', r.stateRoot)
  );
  return row;
}

export async function prepare(dir) {
  const desk = await openDesk(dir, true);
  const rows = [];
  const receiptsByQuery = new Map();
  for (const order of orders) {
    const query = order[1];
    if (!receiptsByQuery.has(query)) {
      // A one-hit cap would hide the second Grove rule.
      const { receipts } = await desk.service.search(
        { query, imageIds: [id], limit: 2 },
        caller
      );
      check(
        receipts.length === 1 && receipts[0].imageId === id,
        'Expected one handbook'
      );
      receiptsByQuery.set(query, receipts[0].receiptId);
    }
    rows.push(await task(desk, order, receiptsByQuery.get(query)));
  }
  await save(join(dir, 'tasks.json'), rows);
  return rows;
}

const choices = ['Supported', 'Contradicted', 'Insufficient evidence'];

function verdict(annotation) {
  const result = annotation.result;
  check(
    Array.isArray(result) && result.length === 1,
    'Expected one review result'
  );
  const r = result[0];
  const answer = r.value?.choices;
  check(
    r.type === 'choices' &&
      r.from_name === 'verdict' &&
      r.to_name === 'reply' &&
      Array.isArray(answer) &&
      answer.length === 1 &&
      choices.includes(answer[0]),
    'Invalid verdict'
  );
  return answer[0];
}

export async function audit(dir, exported) {
  const desk = await openDesk(dir, false);
  const original = await read(join(dir, 'tasks.json'));
  const incoming = new Map();
  check(Array.isArray(exported), 'Use a full Label Studio JSON export');
  for (const row of exported) {
    const key = row.data?.case_id;
    check(
      orders.some(([k]) => k === key) && !incoming.has(key),
      'Unknown or duplicate case'
    );
    incoming.set(key, row);
  }
  const report = [];
  for (const [i, order] of orders.entries()) {
    const key = order[0];
    const expected = await task(desk, order, original[i].data.receipt);
    const row = incoming.get(key);
    if (row) {
      check(
        Object.entries(expected.data).every(([k, v]) => row.data[k] === v),
        'Changed review context for ' + key
      );
      check(Array.isArray(row.annotations), 'Missing annotations array');
    }
    // Never count predictions, skipped annotations or majority votes as a final verdict.
    const votes = new Set();
    for (const annotation of row?.annotations ?? []) {
      const { was_cancelled = false } = annotation;
      check(typeof was_cancelled === 'boolean', 'Invalid cancellation flag');
      if (!was_cancelled) votes.add(verdict(annotation));
    }
    const [label] = votes;
    const predicted = expected.predictions[0]?.result[0].value.choices[0];
    let status;
    if (!votes.size) status = 'pending';
    else if (votes.size > 1) status = 'disputed';
    else if (!predicted) status = 'reviewed after abstention';
    else status = label === predicted ? 'agreed' : 'overridden';
    report.push({
      case_id: key,
      status,
      verdict: votes.size === 1 ? label : null,
    });
  }
  return report;
}
