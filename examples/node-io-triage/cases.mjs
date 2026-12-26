import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { observe } from './observe.mjs';

// Small reproducible workloads. Never exhaust a real descriptor table.
export async function cases(root) {
  const file = path.join(root, 'private-fixture-name');
  await writeFile(file, 'private-fixture-content');
  const read = () => readFile(file, 'utf8');
  const inspect = () => stat(file);
  const control = observe(2);
  await assert.rejects(
    control.read(file, () => readFile(file + '.missing')),
    { code: 'ENOENT' }
  );
  assert.equal(await control.read(file, read), 'private-fixture-content');
  await Promise.all([control.stat(inspect), control.stat(inspect)]);
  control.retryStarting();
  control.watchError('EMFILE');
  control.watchError('EACCES');
  assert.deepEqual(control.report().questions, []);

  const workload = observe(2);
  await workload.read(file, read);
  await workload.read(file, read);
  await Promise.all(Array.from({ length: 3 }, () => workload.stat(inspect)));
  assert.equal(workload.report().peak, 3);
  assert.equal(workload.report().reads, 2);
  assert.equal(workload.report().distinct, 1);

  const idle = observe(2);
  idle.watchError('EMFILE');
  idle.watchError('EMFILE');

  // Hold a sibling across a failure. A barrier makes the result independent
  // of the filesystem and timer resolution.
  async function handoff(drain) {
    const attempt = observe(2);
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    const batch = [
      attempt.stat(() => held),
      attempt.stat(() => stat(file + '.missing')),
    ];
    await assert.rejects(Promise.all(batch), { code: 'ENOENT' });
    if (!drain) attempt.retryStarting();
    release();
    await Promise.allSettled(batch);
    if (drain) attempt.retryStarting();
    assert.equal(attempt.report().pending, 0);
    return attempt.report();
  }
  const retry = await handoff(false);
  assert.equal(retry.atRetry, 1);
  assert.deepEqual((await handoff(true)).questions, []);

  return [
    [idle.report(), ['watch']],
    [workload.report(), ['reads', 'burst']],
    [retry, ['retry']],
  ];
}
