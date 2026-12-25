import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { scanWorkspace } from '../dist/scan.js';

test('scanWorkspace indexes Python functions and classes with multi-line headers completely', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-py-multiline-'));
  try {
    await writeFile(
      path.join(tmp, 'service.py'),
      [
        'def compute(',
        '    x: int,',
        '    y: int,',
        '    sep: str = "):",  # comment with ) and :',
        ') -> int:',
        '    total = x + y',
        '    return total',
        '',
        'class Worker(',
        '    BaseWorker,',
        '    AuditMixin,',
        '):',
        '    async def run(',
        '        self,',
        '        payload: dict[str, int],',
        '    ) -> bool:',
        '        return bool(payload)',
        '',
        'def after_class() -> None:',
        '    pass',
        '',
      ].join('\n'),
      'utf8'
    );

    const chunks = await scanWorkspace(tmp);
    const byName = new Map(
      chunks
        .filter((chunk) => chunk.kind !== 'structure')
        .map((chunk) => [chunk.name, chunk])
    );

    const compute = byName.get('compute');
    assert.ok(compute, 'expected compute function chunk');
    assert.equal(compute.kind, 'function');
    assert.equal(compute.start, 1);
    assert.equal(compute.end, 7);
    assert.match(compute.text, /return total/u);
    assert.match(compute.signature, /\) -> int:/u);

    const worker = byName.get('Worker');
    assert.ok(worker, 'expected Worker class chunk');
    assert.equal(worker.kind, 'class');
    assert.equal(worker.start, 9);
    assert.equal(worker.end, 17);
    assert.match(worker.text, /return bool\(payload\)/u);
    assert.match(worker.signature, /AuditMixin,/u);

    const runMethod = byName.get('run');
    assert.ok(runMethod, 'expected run method chunk');
    assert.equal(runMethod.kind, 'method');
    assert.equal(runMethod.start, 13);
    assert.equal(runMethod.end, 17);
    assert.match(runMethod.text, /return bool\(payload\)/u);
    assert.match(runMethod.signature, /\) -> bool:/u);

    const afterClass = byName.get('after_class');
    assert.ok(afterClass, 'expected after_class function chunk');
    assert.equal(afterClass.kind, 'function');
    assert.equal(afterClass.start, 19);
    assert.equal(afterClass.end, 20);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
