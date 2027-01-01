import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import * as core from '../../core/dist/index.js';
import {
  syntheticCallerRedactedBundle,
  syntheticCommittedBundle,
  syntheticQueryBundle,
  withDifferentValues,
} from '../../core/test/receipt-share-preview.fixture.mjs';
import { previewReceiptFiles } from '../bin/receipt-preview.mjs';

// The command receives the same decoded JSON values as the receipt reader.
function run(files, { summary = true, print = () => {} } = {}) {
  const names = files.map((_, i) => 'fictional-' + i + '.json');
  const inputs = new Map(names.map((name, i) => [name, files[i]]));
  const args = summary ? ['--summary', ...names] : names;
  return previewReceiptFiles(args, { core, print }, async (file) => {
    const value = inputs.get(path.basename(file));
    if (value instanceof Error) throw value;
    return value;
  });
}

test('one file prints exactly the Core preview', async () => {
  const bundle = syntheticCallerRedactedBundle();
  const output = [];
  const result = await run([bundle], {
    summary: false,
    print: (line) => output.push(line),
  });
  assert.deepEqual(result, core.previewKnoloQueryReceiptSharing(bundle));
  assert.deepEqual(output, [JSON.stringify(result, null, 2)]);
});

test('separates retained query data from conflicting markers', async () => {
  const original = syntheticQueryBundle();
  const terms = syntheticCallerRedactedBundle();
  const search = syntheticCallerRedactedBundle();
  delete search.receipt.queryResult.plan.textQuery;
  search.receipt.queryResult.plan.search = 'fictional-search';
  const conflict = syntheticQueryBundle();
  conflict.redacted = { caller: true };
  const unknown = syntheticQueryBundle();
  delete unknown.redacted;
  unknown.receipt.queryResult.plan.textQuery.terms = [];
  unknown.receipt.queryResult.plan.search = [];
  const inputs = [original, terms, search, conflict, unknown];
  const output = [];
  const report = await run(inputs, { print: (line) => output.push(line) });
  assert.equal(report.bundles, 5);
  assert.deepEqual(report.redaction, {
    callerOmitted: 2,
    callerRetained: 1,
    conflict: 1,
    unknown: 1,
  });
  assert.equal(report.fields.queryText.present, 5);
  assert.equal(report.fields.queryText.presentAfterCallerOmission, 2);
  assert.equal(report.fields.caller.present, 3);
  assert.equal(report.fields.caller.presentAfterCallerOmission, 0);
  assert.deepEqual(report.fields.planTerms, {
    present: 3,
    empty: 1,
    absent: 1,
    unexpected: 0,
    presentAfterCallerOmission: 1,
  });
  assert.deepEqual(report.fields.planSearch, {
    present: 1,
    empty: 3,
    absent: 0,
    unexpected: 1,
    presentAfterCallerOmission: 1,
  });
  for (const field of Object.values(report.fields)) {
    const { present, empty, absent, unexpected } = field;
    assert.equal(present + empty + absent + unexpected, inputs.length);
    assert.ok(field.presentAfterCallerOmission <= field.present);
  }
  assert.deepEqual(output, [JSON.stringify(report, null, 2)]);
  assert.doesNotMatch(output[0], /fictional|moon|kites|sha256-|qr_|\.json/i);
  assert.deepEqual(await run([...inputs].reverse()), report);
});

test('one batch can contain both redaction layouts and a conflicting copy', async () => {
  const legacy = syntheticCallerRedactedBundle();
  const current = syntheticCommittedBundle({ redacted: true });
  const conflict = syntheticCommittedBundle({ redacted: true });
  conflict.receipt.callerSalt = 'fictional-leftover';
  const batch = [legacy, current, conflict];
  const report = await run(batch);
  assert.equal(report.redaction.callerOmitted, 2);
  assert.equal(report.redaction.conflict, 1);
  assert.equal(report.fields.queryText.presentAfterCallerOmission, 2);
  assert.equal(report.fields.recordDigest.presentAfterCallerOmission, 1);
  assert.equal(report.fields.callerCommitment.presentAfterCallerOmission, 1);
  assert.equal(report.fields.callerSalt.presentAfterCallerOmission, 0);
  assert.equal(report.fields.callerSalt.present, 1);
  assert.deepEqual(await run(batch.map(withDifferentValues)), report);
});

test('changing values and paths leaves the full summary byte-identical', async () => {
  const bundles = [syntheticQueryBundle(), syntheticCallerRedactedBundle()];
  const before = structuredClone(bundles);
  const first = [];
  await run(bundles, { print: (line) => first.push(line) });
  assert.deepEqual(bundles, before);
  const second = [];
  const variants = bundles.map(withDifferentValues);
  const names = ['other folder/first.json', 'other folder/second.json'];
  await previewReceiptFiles(
    ['--summary', ...names],
    { core, print: (line) => second.push(line) },
    async (file) => variants[names.findIndex((n) => path.resolve(n) === file)]
  );
  assert.equal(first.length, 1);
  assert.deepEqual(second, first);
});

test('emptying the last term affects only the relevant receipt counts', async () => {
  const bundle = syntheticCallerRedactedBundle();
  const terms = bundle.receipt.queryResult.plan.textQuery.terms;
  const two = await run([bundle]);
  terms.pop();
  assert.deepEqual(await run([bundle]), two);
  terms.pop();
  const empty = await run([bundle]);
  assert.deepEqual(empty, {
    ...two,
    fields: {
      ...two.fields,
      planTerms: {
        ...two.fields.planTerms,
        present: 0,
        empty: 1,
        presentAfterCallerOmission: 0,
      },
    },
  });
});

test('counts bundles once regardless of term count or batch size', async () => {
  const bundles = Array.from({ length: 1000 }, (_, index) => {
    const bundle = index % 2 === 0
      ? syntheticCallerRedactedBundle()
      : syntheticQueryBundle();
    bundle.receipt.query = 'fictional-question-' + index;
    if (index % 4 === 0) bundle.receipt.queryResult.plan.textQuery.terms = [];
    return bundle;
  });
  const report = await run(bundles);
  assert.equal(report.bundles, 1000);
  assert.equal(report.fields.queryText.presentAfterCallerOmission, 500);
  assert.equal(report.fields.planTerms.presentAfterCallerOmission, 250);
  assert.equal(report.fields.planTerms.present, 750);
  assert.equal(report.fields.caller.absent, 500);
  assert.doesNotMatch(JSON.stringify(report), /fictional-question/);
});

test('a later input error produces no partial output or source values', async () => {
  const output = [];
  const options = { print: (line) => output.push(line) };
  for (const [input, message] of [
    [
      new Error('fictional-directory/private.json: fictional query'),
      'Cannot read input 2 as a UTF-8 JSON bundle.',
    ],
    [null, 'Expected a v1 query bundle at input 2.'],
    [
      { ...syntheticQueryBundle(), receipt: {} },
      'Expected a v1 query bundle at input 2.',
    ],
  ]) {
    await assert.rejects(run([syntheticQueryBundle(), input], options), {
      message,
    });
  }
  assert.deepEqual(output, []);
});

test('rejects unsupported arguments and missing Core support before reads', async () => {
  const unexpected = () => assert.fail('unexpected read or output');
  for (const args of [
    [],
    ['--summary'],
    ['a', 'b'],
    ['a', '--out', 'b'],
    ['--summary', '--summary', 'a'],
    ['--summary', 'a', '--redact'],
  ]) {
    await assert.rejects(
      previewReceiptFiles(args, { core, print: unexpected }, unexpected),
      /^Error: Usage: knolo receipt preview /
    );
  }
  await assert.rejects(
    previewReceiptFiles(['a'], { core: {}, print: unexpected }, unexpected),
    /compatible @knolo\/core/
  );
});
