import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const { exports } = JSON.parse(
  readFileSync(path.join(root, 'package.json'), 'utf8')
);

for (const kind of ['Node10', 'NodeNext', 'Bundler']) {
  test(`TypeScript finds the types of every entry point with moduleResolution ${kind}`, () => {
    for (const [entry, target] of Object.entries(exports)) {
      if (entry === './package.json') continue;
      const name = `@knolo/core${entry.slice(1)}`;
      const { resolvedModule } = ts.resolveModuleName(
        name,
        path.join(root, 'test', 'app.ts'),
        { moduleResolution: ts.ModuleResolutionKind[kind] },
        ts.sys
      );
      assert.ok(resolvedModule, `${name} has no types`);
      assert.equal(
        realpathSync(resolvedModule.resolvedFileName),
        realpathSync(path.join(root, target.types))
      );
    }
  });
}
