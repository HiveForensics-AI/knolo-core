import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual as same } from 'node:util';
import { bindVerifiedAnswer, runReceiptCli } from './receipt.mjs';

// Use the exact receipt export encoding, including the trailing LF.
function bind(bundle, answer) {
  const raw = Buffer.from(JSON.stringify(bundle, null, 2) + '\n');
  return bindVerifiedAnswer([{ raw, bundle }], answer);
}

export async function collectEvidence(
  row,
  { auditDir, policyPath, core, bytes }
) {
  if (row.receiptIds.length !== 1)
    throw new Error('Expected one eval query receipt.');
  const bundle = await runReceiptCli(
    [
      'export',
      row.receiptIds[0],
      '--audit-dir',
      auditDir,
      '--policy',
      policyPath,
      '--redact',
    ],
    { core, print: () => {} }
  );
  core.verifyKnoloReceiptBundleV1(bundle, bytes, { strict: true });
  return { bundle, binding: bind(bundle, row.answer) };
}

export async function verifyEvalSide(core, path, questions, record, side) {
  const bytes = await readFile(path);
  const image = core.mountKnowledgeImageV5(bytes);
  const objects = new Map(image.objects.map((o) => [o.id, o]));
  const decoder = new TextDecoder('utf8', { fatal: true, ignoreBOM: true });
  const expected = new Map(questions.questions.map((q) => [q.id, q.question]));
  const checked = new Map();
  if (
    !expected.size ||
    expected.size !== questions.questions.length ||
    record.results.length !== expected.size
  ) {
    throw new Error(
      'Evidence verification requires one result per question on the ' +
        side +
        ' side.'
    );
  }
  for (const [index, row] of record.results.entries()) {
    const fail = (reason) => {
      throw new Error(
        'Cannot verify ' + side + ' result ' + (index + 1) + ': ' + reason + '.'
      );
    };
    if (
      typeof row?.id !== 'string' ||
      !expected.has(row.id) ||
      checked.has(row.id) ||
      typeof row.question !== 'string' ||
      row.question !== expected.get(row.id)
    ) {
      fail('question mismatch or duplicate ID');
    }
    const { bundle, binding } = row.evidence ?? {};
    if (!bundle || !binding)
      fail('missing evidence, use eval run --with-evidence');
    let info;
    try {
      info = core.verifyKnoloReceiptBundleV1(bundle, bytes, { strict: true });
    } catch {
      fail('receipt replay failed');
    }
    const receipt = bundle.receipt;
    if (
      !info.ok ||
      info.decision !== 'allow' ||
      info.integrity !== 'record-and-replay' ||
      info.verificationLevel !== 'record-digest' ||
      !info.redactedCaller ||
      info.principal !== 'box:reader' ||
      receipt.imageId !== 'eval' ||
      !same(row.receiptIds, [info.receiptId]) ||
      !same(record.system?.pack, {
        byteSha256: info.byteSha256,
        stateRoot: info.stateRoot,
      })
    ) {
      fail('unexpected receipt, reader or pack pin');
    }
    if (
      !same(
        receipt.returned.map((r) => r.objectId),
        receipt.authorization.allowedHits.map((h) => h.objectId)
      )
    ) {
      fail('returned passages differ from authorized hits');
    }
    const query = row.question.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (receipt.query !== query)
      fail('receipt belongs to a different question');

    // Reconstruct the extractive response even if someone generated a new
    // binding for an edited answer. Never accept a self-reported status.
    const passages = [],
      sources = new Set();
    for (const { objectId, start, end } of receipt.returned) {
      const object = objects.get(objectId);
      if (!object || start !== 0 || end <= 0 || end > object.bytes.length)
        fail('invalid passage');
      passages.push(decoder.decode(object.bytes.subarray(start, end)));
      const source = object.meta?.path;
      if (typeof source === 'string' && source.length) sources.add(source);
    }
    if (
      row.answer !== passages.join('\n') ||
      row.abstained !== (passages.length === 0) ||
      !same(row.citations, [...sources])
    ) {
      fail('answer, abstention or citations differ from returned passages');
    }
    if (!same(binding, bind(bundle, row.answer)))
      fail('answer binding mismatch');
    checked.set(row.id, { status: 'verified', receiptId: info.receiptId });
  }
  return checked;
}
