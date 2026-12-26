import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NODE_BUILTINS = new Set(
  builtinModules.flatMap((name) =>
    name.startsWith('node:') ? [name, name.slice(5)] : [name, `node:${name}`]
  )
);

const SPECIFIER_RE =
  /(?:^|[^\w$])(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|(?:^|[^\w$.])import\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:^|[^\w$.])require\s*\(\s*['"]([^'"]+)['"]\s*\)/gm;

function extractSpecifiers(source) {
  const specs = [];
  for (const match of source.matchAll(SPECIFIER_RE)) {
    const specifier = match[1] ?? match[2] ?? match[3];
    if (specifier) specs.push(specifier);
  }
  return specs;
}

function isNodeBuiltinSpecifier(specifier) {
  return (
    specifier.startsWith('node:') ||
    NODE_BUILTINS.has(specifier) ||
    NODE_BUILTINS.has(specifier.split('/')[0])
  );
}

async function assertNoTransitiveNodeImports(entryPath, label, coreRoot) {
  const visited = new Set();
  const queue = [path.resolve(entryPath)];
  while (queue.length > 0) {
    const current = queue.shift();
    if (visited.has(current)) continue;
    visited.add(current);
    const source = await readFile(current, 'utf8');
    const rel = path.relative(coreRoot, current).split(path.sep).join('/');
    for (const specifier of extractSpecifiers(source)) {
      if (isNodeBuiltinSpecifier(specifier)) {
        assert.fail(
          `${label} (${rel}) must not import Node stdlib specifier: ${specifier}`
        );
      }
      if (specifier.startsWith('.')) {
        const resolved = path.resolve(path.dirname(current), specifier);
        if (existsSync(resolved) && !visited.has(resolved)) {
          queue.push(resolved);
        }
      }
    }
  }
}

export async function verifyRuntimeNoNode(
  coreRoot = fileURLToPath(new URL('..', import.meta.url))
) {
  const distIndexPath = path.join(coreRoot, 'dist/index.js');
  const karIndexPath = path.join(coreRoot, 'dist/experimental/kar/index.js');
  const authoringIndexPath = path.join(
    coreRoot,
    'dist/experimental/kar/authoring/index.js'
  );
  const publicKarPath = path.join(coreRoot, 'dist/kar/index.js');
  const publicAuthoringPath = path.join(
    coreRoot,
    'dist/kar/authoring/index.js'
  );
  const compositionIndexPath = path.join(coreRoot, 'dist/composition/index.js');
  const cortexIndexPath = path.join(coreRoot, 'dist/cortex/index.js');
  const kiteIndexPath = path.join(coreRoot, 'dist/kite/index.js');
  const rootSourcePath = path.join(coreRoot, 'src/index.ts');

  const runtimeBundle = await readFile(distIndexPath, 'utf8');
  const karBundle = await readFile(karIndexPath, 'utf8');
  const authoringBundle = await readFile(authoringIndexPath, 'utf8');
  const publicKarBundle = await readFile(publicKarPath, 'utf8');
  const publicAuthoringBundle = await readFile(publicAuthoringPath, 'utf8');
  const compositionBundle = await readFile(compositionIndexPath, 'utf8');
  const cortexBundle = await readFile(cortexIndexPath, 'utf8');
  const kiteBundle = await readFile(kiteIndexPath, 'utf8');
  const rootSource = await readFile(rootSourcePath, 'utf8');

  const entries = [
    [distIndexPath, 'Runtime entry'],
    [karIndexPath, 'Experimental KAR entry'],
    [authoringIndexPath, 'CEG authoring entry'],
    [publicKarPath, 'Public KAR entry'],
    [publicAuthoringPath, 'Public CEG authoring entry'],
    [compositionIndexPath, 'Composition entry'],
    [cortexIndexPath, 'Cortex entry'],
    [kiteIndexPath, 'KITE entry'],
  ];
  for (const [entryPath, label] of entries) {
    await assertNoTransitiveNodeImports(entryPath, label, coreRoot);
  }

  const forbidden = ['node:fs', 'fs/promises', 'node:path', 'node:crypto'];
  for (const token of forbidden) {
    assert.equal(
      runtimeBundle.includes(token),
      false,
      `Runtime entry must not include Node stdlib reference: ${token}`
    );
    assert.equal(
      karBundle.includes(token),
      false,
      `Experimental KAR entry must not include Node stdlib reference: ${token}`
    );
    assert.equal(
      publicKarBundle.includes(token),
      false,
      `Public KAR entry must not include Node stdlib reference: ${token}`
    );
    assert.equal(
      publicAuthoringBundle.includes(token),
      false,
      `Public CEG authoring entry must not include Node stdlib reference: ${token}`
    );
    assert.equal(
      authoringBundle.includes(token),
      false,
      `CEG authoring entry must not include Node stdlib reference: ${token}`
    );
  }

  assert.equal(
    runtimeBundle.includes('experimental/kar'),
    false,
    'Root runtime entry must not load experimental KAR'
  );
  assert.equal(
    runtimeBundle.includes('/kar/index'),
    false,
    'Root runtime entry must not load the public KAR entry'
  );
  assert.equal(
    karBundle.includes('/authoring'),
    false,
    'KAR retrieval entry must not load the CEG authoring compiler'
  );
  assert.equal(
    publicKarBundle.includes('/authoring'),
    false,
    'Public KAR entry must not load the CEG authoring compiler'
  );

  for (const token of [
    'node:fs',
    'fs/promises',
    'node:path',
    'node:crypto',
    '/authoring',
  ]) {
    assert.equal(
      compositionBundle.includes(token),
      false,
      `Composition entry must not include ${token}`
    );
    assert.equal(
      cortexBundle.includes(token),
      false,
      `Cortex entry must not include ${token}`
    );
    assert.equal(
      kiteBundle.includes(token),
      false,
      `KITE entry must not include ${token}`
    );
  }

  assert.equal(
    runtimeBundle.includes('createCompositionRecord'),
    false,
    'Root runtime entry must not export composition'
  );
  assert.equal(
    runtimeBundle.includes('composition-record-1'),
    false,
    'Root runtime entry must not name composition records'
  );
  assert.equal(
    rootSource.includes('createCompositionRecord'),
    false,
    'Root source entry must not export composition'
  );
  assert.equal(
    rootSource.includes('composition-record-1'),
    false,
    'Root source entry must not name composition records'
  );
  assert.equal(
    publicKarBundle.includes('composition-record-1'),
    false,
    'Public KAR entry must not name composition records'
  );
  assert.equal(
    runtimeBundle.includes('createCortexSession'),
    false,
    'Root runtime entry must not export Knolo Cortex'
  );
  assert.equal(
    runtimeBundle.includes('knolo-cortex-trace-1'),
    false,
    'Root runtime entry must not name cortex traces'
  );
  assert.equal(
    rootSource.includes('createCortexSession'),
    false,
    'Root source entry must not export Knolo Cortex'
  );
  assert.equal(
    runtimeBundle.includes('evaluateKite'),
    false,
    'Root runtime entry must not export KITE'
  );
  assert.equal(
    runtimeBundle.includes('knolo-kite-contract-1'),
    false,
    'Root runtime entry must not name KITE contracts'
  );
  assert.equal(
    rootSource.includes('evaluateKite'),
    false,
    'Root source entry must not export KITE'
  );
  assert.equal(
    rootSource.includes('knolo-kite-contract-1'),
    false,
    'Root source entry must not name KITE contracts'
  );
  assert.equal(
    publicKarBundle.includes('knolo-cortex-trace-1'),
    false,
    'Public KAR entry must not name cortex traces'
  );
}

function isMainEntry(argvPath, metaUrl) {
  if (!argvPath) return false;
  const left = path.resolve(argvPath);
  const right = fileURLToPath(metaUrl);
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

if (isMainEntry(process.argv[1], import.meta.url)) {
  await verifyRuntimeNoNode();
  console.log('Runtime bundle contains no Node stdlib specifiers.');
}
