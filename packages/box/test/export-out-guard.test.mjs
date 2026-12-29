import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildBox } from '../dist/build.js';
import { defaultBoxConfig } from '../dist/config.js';
import { exportBox } from '../dist/export.js';

test('exportBox refuses to export into config.output directly or via symlink and distinguishes corrupt pins.json from missing pins.json', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-export-guard-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const output = path.join(dir, 'box-out');
  const files = path.join(dir, 'files');
  await mkdir(files, { recursive: true });
  await writeFile(
    path.join(files, 'guide.md'),
    '# Public guide\n\nClean docs.\n'
  );
  const config = defaultBoxConfig({}, dir);
  config.output = output;
  config.scopes.files.roots = [files];
  config.scopes.skills.roots = [];
  config.scopes.memory.roots = [];
  config.scopes.transcripts.roots = [];

  await buildBox(config);

  await assert.rejects(
    () =>
      exportBox({
        config,
        out: output,
        license: 'Apache-2.0',
        scopes: ['files'],
      }),
    (err) =>
      err.code === 'BOX_EXPORT' &&
      /Export directory must differ from box output directory/.test(err.message)
  );

  // A symlink/junction pointing to config.output must also be rejected.
  const linkOut = path.join(dir, 'box-out-link');
  await symlink(
    output,
    linkOut,
    process.platform === 'win32' ? 'junction' : 'dir'
  );
  await assert.rejects(
    () =>
      exportBox({
        config,
        out: linkOut,
        license: 'Apache-2.0',
        scopes: ['files'],
      }),
    (err) =>
      err.code === 'BOX_EXPORT' &&
      /Export directory must differ from box output directory/.test(err.message)
  );

  await writeFile(path.join(output, 'pins.json'), '{not valid json');
  await assert.rejects(
    () =>
      exportBox({
        config,
        out: path.join(dir, 'dist-export'),
        license: 'Apache-2.0',
        scopes: ['files'],
      }),
    (err) =>
      err.code === 'BOX_EXPORT' &&
      /pins\.json is invalid JSON/.test(err.message)
  );
});
