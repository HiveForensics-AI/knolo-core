// Trusted Node host. Send Spark only two lists of numbered ranges.
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { citeReceiptBundle } from '@knolo/tools';

const skills = fileURLToPath(new URL('./skills/', import.meta.url));
const sha = (data) => createHash('sha256').update(data).digest('hex');

export function project({ before, after, image, pins, principal, required }) {
  const keys = new Map();
  function verify(raw) {
    const bundle = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(raw)
    );
    const { report, answer } = citeReceiptBundle(bundle, image, raw);
    if (
      report.integrity !== 'record-and-replay' ||
      report.redactedCaller ||
      report.byteSha256 !== pins.sha256 ||
      report.stateRoot !== pins.stateRoot ||
      report.principal !== principal ||
      report.decision !== 'allow'
    ) {
      throw new Error(
        'Expected an unredacted, allowed query for the selected pack and principal'
      );
    }
    // A hit can be authorized without being returned. Count only the spans
    // recorded as returned. Keep the query, caller and object IDs on this side.
    const spans = bundle.receipt.returned.map(({ objectId, start, end }) => {
      if (!keys.has(objectId)) keys.set(objectId, keys.size);
      return [keys.get(objectId), start, end];
    });
    // Omit the optional free-form pack reference in the report.
    const { byteSha256, stateRoot } = answer.pack;
    return { spans, answer: { ...answer, pack: { byteSha256, stateRoot } } };
  }
  const a = verify(before);
  const b = verify(after);
  const input = { before: a.spans, after: b.spans };
  if (required !== undefined) {
    const { objectId, start, end } = required ?? {};
    const key = keys.get(objectId);
    if (
      key === undefined ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start >= end
    ) {
      throw new Error('Expected a known object and a nonempty required range');
    }
    // Never forward the object ID, a source label or caller-supplied text.
    input.required = [key, start, end];
  }
  return {
    input: JSON.stringify(input),
    citations: { before: a.answer, after: b.answer },
  };
}

function checkFile(files, path, data) {
  if (
    files.length !== 1 ||
    files[0].path !== path ||
    files[0].sha256 !== sha(data)
  ) {
    throw new Error('Spark execution receipt does not match the file');
  }
}

// harness and python must point to a trusted local SparkACEHarness checkout
// and interpreter. Neither comes from the model, receipt or image.
export async function compare(pair, { harness, python }) {
  const { input, citations } = project(pair);
  const module = (name) =>
    import(pathToFileURL(join(harness, 'packages/core/src/skills', name)));
  const { loadSkillCatalog } = await module('catalog.js');
  const { StructuredSkillExecutor } = await module('structured-executor.js');
  const { skills: catalog, tools } = await loadSkillCatalog(skills, 'user');
  const tool = tools.find((entry) => entry.name === 'op_knolo_delta');
  const { id, operation } = tool._meta['sparkaceharness/skill'];
  const skill = catalog.find((entry) => entry.id === id);
  const executor = new StructuredSkillExecutor({
    directory: join(harness, 'resources/python'),
  });
  const directory = await mkdtemp(
    join(await realpath(tmpdir()), 'knolo-delta-')
  );
  const source = join(directory, 'spans.json');
  const report = join(directory, 'delta.json');
  try {
    await writeFile(source, input, { flag: 'wx', mode: 0o600 });
    const { receipt } = await executor.execute({
      skill,
      operation,
      baseDirectory: skill.directory,
      parameters: { source: 'spans.json', report: 'delta.json' },
      directory,
      python,
      environment: { PATH: process.env.PATH },
      signal: AbortSignal.timeout(30000),
      authorize({ tool, targets }) {
        const expected =
          tool === 'read' ? source : tool === 'write' ? report : null;
        if (!expected || targets.length !== 1 || targets[0] !== expected) {
          throw new Error('Unexpected Spark operation target');
        }
      },
    });
    const output = await readFile(report);
    if (
      receipt.version !== 1 ||
      receipt.operation !== operation ||
      receipt.mutations.length
    ) {
      throw new Error('Unexpected Spark execution receipt');
    }
    checkFile(receipt.inputs, source, input);
    checkFile(receipt.outputs, report, output);
    return { bytes: JSON.parse(output), citations };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
