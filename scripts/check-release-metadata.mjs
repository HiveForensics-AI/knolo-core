import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const releaseVersion = '6.2.1';
const coreReleaseVersion = '6.2.8';
const cliReleaseVersion = '6.2.14';
const reflexReleaseVersion = '0.2.2';
const platformVersion = '5.5.1';
const pythonVersion = '5.6.0';
const coreRange = '^6.0.0';
const cliCoreRange = '^6.2.0';
const cliKiteCoreRange = '^6.2.3';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function readUtf8(rootDir, relativePath) {
  return utf8Decoder.decode(readFileSync(path.join(rootDir, relativePath)));
}

function readJson(rootDir, relativePath) {
  return JSON.parse(readUtf8(rootDir, relativePath));
}

export function checkReleaseMetadata(rootDir = defaultRoot) {
  if (typeof rootDir !== 'string' || !rootDir.trim()) {
    throw new TypeError('rootDir must be a non-empty string.');
  }
  const root = path.resolve(rootDir);

  const coveredPackageDirs = new Set();

  const npmPackages = [
    'packages/core/package.json',
    'packages/cli/package.json',
    'packages/langchain/package.json',
    'packages/llamaindex/package.json',
    'packages/semantic-ollama/package.json',
    'packages/create-knolo-app/package.json',
  ];

  const reflexPackage = readJson(root, 'packages/reflex/package.json');
  coveredPackageDirs.add('reflex');
  assert.equal(reflexPackage.name, '@knolo/reflex');
  assert.equal(reflexPackage.version, reflexReleaseVersion);
  assert.equal(reflexPackage.license, 'Apache-2.0');
  assert.equal(reflexPackage.publishConfig?.access, 'public');
  assert.equal(reflexPackage.dependencies?.['@knolo/core'], coreRange);
  assert.ok(existsSync(path.join(root, 'packages/reflex/README.md')));

  for (const relativePath of npmPackages) {
    coveredPackageDirs.add(path.basename(path.dirname(relativePath)));
    const pkg = readJson(root, relativePath);
    const expectedVersion =
      relativePath === 'packages/cli/package.json'
        ? cliReleaseVersion
        : relativePath === 'packages/core/package.json'
          ? coreReleaseVersion
          : relativePath === 'packages/semantic-ollama/package.json'
            ? '6.2.2'
            : releaseVersion;
    assert.equal(
      pkg.version,
      expectedVersion,
      `${relativePath} must be ${expectedVersion}.`
    );
    assert.notEqual(pkg.private, true, `${relativePath} is marked private.`);
    assert.equal(
      pkg.license,
      'Apache-2.0',
      `${relativePath} must declare Apache-2.0.`
    );
    assert.ok(
      pkg.repository?.url,
      `${relativePath} is missing repository metadata.`
    );
    assert.ok(
      existsSync(path.join(root, path.dirname(relativePath), 'README.md')),
      `${relativePath} is missing a package README.`
    );

    if (pkg.name.startsWith('@')) {
      assert.equal(
        pkg.publishConfig?.access,
        'public',
        `${relativePath} must publish as public.`
      );
    }

    for (const dependencyGroup of [
      'dependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      for (const [name, range] of Object.entries(pkg[dependencyGroup] ?? {})) {
        if (name.startsWith('@knolo/')) {
          const expected =
            relativePath === 'packages/cli/package.json' &&
            name === '@knolo/core'
              ? cliKiteCoreRange
              : relativePath === 'packages/cli/package.json' &&
                  name === '@knolo/exchange'
                ? '^0.1.1'
                : coreRange;
          assert.equal(
            range,
            expected,
            `${relativePath} has stale ${name} range.`
          );
        }
      }
    }
  }

  const template = readJson(
    root,
    'packages/create-knolo-app/template/package.json'
  );
  assert.equal(template.dependencies['@knolo/core'], coreRange);
  assert.equal(template.devDependencies['@knolo/cli'], coreRange);

  const rustCore = readUtf8(root, 'packages/core-rust/Cargo.toml');
  const rustIcp = readUtf8(root, 'packages/icp-canister/Cargo.toml');
  assert.match(rustCore, new RegExp(`version = "${platformVersion}"`));
  assert.match(rustIcp, new RegExp(`version = "${platformVersion}"`));
  assert.match(
    rustIcp,
    new RegExp(
      `knolo-core-rust = \\{ path = "\\.\\./core-rust", version = "${platformVersion}" \\}`
    )
  );

  const pythonProject = readUtf8(root, 'packages/core-python/pyproject.toml');
  const pythonInit = readUtf8(
    root,
    'packages/core-python/src/knolo/__init__.py'
  );
  assert.match(pythonProject, new RegExp(`version = "${pythonVersion}"`));
  assert.match(pythonInit, new RegExp(`__version__ = "${pythonVersion}"`));
  assert.match(
    readUtf8(root, 'packages/core-python/README.md'),
    /V5 Knowledge Image verification/i
  );

  const toolsVersion = '0.2.5';
  const toolsCoreRange = '^6.2.1';
  const toolsKiteCoreRange = '^6.2.3';
  const mcpVersion = '0.2.7';
  const openclawVersion = '0.1.0';
  const toolsPackage = readJson(root, 'packages/knolo-tools/package.json');
  coveredPackageDirs.add('knolo-tools');
  assert.equal(toolsPackage.name, '@knolo/tools');
  assert.equal(toolsPackage.version, toolsVersion);
  assert.equal(toolsPackage.license, 'Apache-2.0');
  assert.notEqual(toolsPackage.private, true);
  assert.equal(toolsPackage.publishConfig?.access, 'public');
  assert.equal(toolsPackage.engines?.node, '>=20');
  assert.equal(toolsPackage.dependencies?.['@knolo/core'], toolsKiteCoreRange);

  const mcpPackage = readJson(root, 'packages/mcp/package.json');
  coveredPackageDirs.add('mcp');
  assert.equal(mcpPackage.name, '@knolo/mcp');
  assert.equal(mcpPackage.version, mcpVersion);
  assert.equal(mcpPackage.license, 'Apache-2.0');
  assert.notEqual(mcpPackage.private, true);
  assert.equal(mcpPackage.publishConfig?.access, 'public');
  assert.equal(mcpPackage.engines?.node, '>=20');
  assert.equal(mcpPackage.mcpName, 'io.github.HiveForensics-AI/knolo');
  assert.equal(mcpPackage.dependencies?.['@knolo/core'], toolsCoreRange);
  assert.equal(mcpPackage.dependencies?.['@knolo/tools'], '^0.2.2');
  assert.equal(mcpPackage.dependencies?.['@knolo/openclaw'], undefined);
  const mcpServer = readJson(root, 'packages/mcp/server.json');
  assert.equal(mcpServer.name, mcpPackage.mcpName);
  assert.equal(mcpServer.version, mcpVersion);
  assert.ok(mcpServer.description.length <= 100);
  assert.equal(mcpServer.packages[0].identifier, '@knolo/mcp');
  assert.equal(mcpServer.packages[0].version, mcpVersion);
  assert.equal(mcpServer.packages[0].transport.type, 'stdio');
  const mcpIndex = readUtf8(root, 'packages/mcp/src/index.ts');
  assert.match(mcpIndex, /name: 'knolo', version: '0\.2\.7'/);

  const boxPackage = readJson(root, 'packages/box/package.json');
  coveredPackageDirs.add('box');
  assert.equal(boxPackage.name, '@knolo/box');
  assert.equal(boxPackage.version, '0.1.4');
  assert.equal(boxPackage.private, undefined);
  assert.equal(boxPackage.dependencies?.['@knolo/core'], toolsCoreRange);
  assert.equal(boxPackage.dependencies?.['@knolo/mcp'], '^0.2.3');
  assert.equal(boxPackage.devDependencies?.['@knolo/tools'], '^0.2.1');

  const evidenceGateVersion = '0.1.3';
  const evidenceGatePackage = readJson(
    root,
    'packages/evidence-gate/package.json'
  );
  coveredPackageDirs.add('evidence-gate');
  assert.equal(evidenceGatePackage.name, '@knolo/evidence-gate');
  assert.equal(evidenceGatePackage.version, evidenceGateVersion);
  assert.equal(evidenceGatePackage.license, 'Apache-2.0');
  assert.notEqual(evidenceGatePackage.private, true);
  assert.equal(evidenceGatePackage.publishConfig?.access, 'public');
  assert.equal(evidenceGatePackage.engines?.node, '>=20');
  assert.equal(evidenceGatePackage.dependencies?.['@knolo/core'], coreRange);
  assert.ok(
    existsSync(path.join(root, 'packages/evidence-gate/README.md')),
    'packages/evidence-gate/package.json is missing a package README.'
  );

  const codeVersion = '0.1.3';
  const codePackage = readJson(root, 'packages/code/package.json');
  coveredPackageDirs.add('code');
  assert.equal(codePackage.name, '@knolo/code');
  assert.equal(codePackage.version, codeVersion);
  assert.equal(codePackage.license, 'Apache-2.0');
  assert.notEqual(codePackage.private, true);
  assert.equal(codePackage.publishConfig?.access, 'public');
  assert.equal(codePackage.engines?.node, '>=20');
  assert.equal(codePackage.dependencies?.['@knolo/core'], cliCoreRange);
  assert.ok(
    existsSync(path.join(root, 'packages/code/README.md')),
    'packages/code/package.json is missing a package README.'
  );

  const aiSdkVersion = '0.1.3';
  const aiSdkPackage = readJson(root, 'packages/ai-sdk/package.json');
  coveredPackageDirs.add('ai-sdk');
  assert.equal(aiSdkPackage.name, '@knolo/ai-sdk');
  assert.equal(aiSdkPackage.version, aiSdkVersion);
  assert.equal(aiSdkPackage.license, 'Apache-2.0');
  assert.notEqual(aiSdkPackage.private, true);
  assert.equal(aiSdkPackage.publishConfig?.access, 'public');
  assert.equal(aiSdkPackage.engines?.node, '>=22');
  assert.equal(aiSdkPackage.dependencies?.['@knolo/core'], toolsKiteCoreRange);
  assert.equal(aiSdkPackage.dependencies?.['@knolo/tools'], '^0.2.2');
  assert.equal(aiSdkPackage.peerDependencies?.ai, '^7.0.0');
  assert.equal(aiSdkPackage.dependencies?.ai, undefined);
  assert.equal(aiSdkPackage.devDependencies?.ai, '7.0.166');

  const mastraVersion = '0.1.3';
  const mastraPackage = readJson(root, 'packages/mastra/package.json');
  coveredPackageDirs.add('mastra');
  assert.equal(mastraPackage.name, '@knolo/mastra');
  assert.equal(mastraPackage.version, mastraVersion);
  assert.equal(mastraPackage.license, 'Apache-2.0');
  assert.notEqual(mastraPackage.private, true);
  assert.equal(mastraPackage.publishConfig?.access, 'public');
  assert.equal(mastraPackage.engines?.node, '>=22.13.0');
  assert.equal(mastraPackage.dependencies?.['@knolo/core'], toolsKiteCoreRange);
  assert.equal(mastraPackage.dependencies?.['@knolo/tools'], '^0.2.2');
  assert.equal(mastraPackage.peerDependencies?.['@mastra/core'], '^1.82.0');
  assert.equal(mastraPackage.dependencies?.['@mastra/core'], undefined);
  assert.equal(mastraPackage.devDependencies?.['@mastra/core'], '1.82.0');
  assert.equal(mastraPackage.devDependencies?.['@knolo/mcp'], '^0.2.4');

  const openaiAgentsVersion = '0.1.3';
  const openaiAgentsPackage = readJson(
    root,
    'packages/openai-agents/package.json'
  );
  coveredPackageDirs.add('openai-agents');
  assert.equal(openaiAgentsPackage.name, '@knolo/openai-agents');
  assert.equal(openaiAgentsPackage.version, openaiAgentsVersion);
  assert.equal(openaiAgentsPackage.license, 'Apache-2.0');
  assert.notEqual(openaiAgentsPackage.private, true);
  assert.equal(openaiAgentsPackage.publishConfig?.access, 'public');
  assert.equal(openaiAgentsPackage.engines?.node, '>=22');
  assert.equal(
    openaiAgentsPackage.dependencies?.['@knolo/core'],
    toolsKiteCoreRange
  );
  assert.equal(openaiAgentsPackage.dependencies?.['@knolo/tools'], '^0.2.2');
  assert.equal(
    openaiAgentsPackage.peerDependencies?.['@openai/agents'],
    '^0.21.0'
  );
  assert.equal(openaiAgentsPackage.dependencies?.['@openai/agents'], undefined);
  assert.equal(
    openaiAgentsPackage.devDependencies?.['@openai/agents'],
    '0.21.0'
  );

  const n8nNodesVersion = '0.1.2';
  const n8nNodesPackage = readJson(
    root,
    'packages/n8n-nodes-knolo/package.json'
  );
  coveredPackageDirs.add('n8n-nodes-knolo');
  assert.equal(n8nNodesPackage.name, 'n8n-nodes-knolo');
  assert.equal(n8nNodesPackage.version, n8nNodesVersion);
  assert.equal(n8nNodesPackage.license, 'Apache-2.0');
  assert.equal(n8nNodesPackage.type, undefined);
  assert.notEqual(n8nNodesPackage.private, true);
  assert.equal(n8nNodesPackage.publishConfig?.access, 'public');
  assert.equal(n8nNodesPackage.engines?.node, '>=22.12');
  assert.equal(n8nNodesPackage.dependencies?.['@knolo/core'], toolsCoreRange);
  assert.equal(n8nNodesPackage.dependencies?.['@knolo/tools'], '^0.2.1');
  assert.deepEqual(n8nNodesPackage.peerDependencies, { 'n8n-workflow': '*' });
  assert.equal(n8nNodesPackage.dependencies?.['n8n-workflow'], undefined);
  assert.equal(n8nNodesPackage.dependencies?.n8n, undefined);
  assert.equal(n8nNodesPackage.dependencies?.['n8n-core'], undefined);
  assert.equal(n8nNodesPackage.devDependencies?.['n8n-workflow'], '2.47.0');
  assert.equal(n8nNodesPackage.n8n?.n8nNodesApiVersion, 1);
  assert.deepEqual(n8nNodesPackage.n8n?.credentials, []);
  assert.deepEqual(n8nNodesPackage.n8n?.nodes, [
    'dist/nodes/Knolo/Knolo.node.js',
  ]);
  assert.equal(
    n8nNodesPackage.keywords?.includes('n8n-community-node-package'),
    true
  );

  const exchangePackage = readJson(root, 'packages/exchange/package.json');
  coveredPackageDirs.add('exchange');
  assert.equal(exchangePackage.name, '@knolo/exchange');
  assert.equal(exchangePackage.version, '0.1.3');
  assert.equal(exchangePackage.dependencies?.['@knolo/core'], '^6.2.2');

  const openclawPackage = readJson(root, 'packages/openclaw/package.json');
  coveredPackageDirs.add('openclaw');
  assert.equal(openclawPackage.name, '@knolo/openclaw');
  assert.equal(openclawPackage.version, openclawVersion);
  assert.equal(openclawPackage.dependencies?.['@knolo/core'], '^5.5.1');
  assert.equal(openclawPackage.dependencies?.['@knolo/tools'], '^0.1.0');
  assert.equal(openclawPackage.engines?.node, '>=24.16.0');

  // Guard against silently omitting newly added publishable workspace packages.
  const packagesDir = path.join(root, 'packages');
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pkgPath = path.join(packagesDir, entry.name, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = readJson(
      root,
      path.join('packages', entry.name, 'package.json')
    );
    if (pkg.private === true) continue;
    assert.ok(
      coveredPackageDirs.has(entry.name),
      `Publishable package packages/${entry.name} (${pkg.name}) is not covered by scripts/check-release-metadata.mjs.`
    );
  }

  return `Release metadata passed for npm ${releaseVersion} with core ${coreReleaseVersion} and CLI ${cliReleaseVersion}. Rust and ICP stay ${platformVersion}. Python is ${pythonVersion}. @knolo/tools is ${toolsVersion}. @knolo/mcp is ${mcpVersion}. @knolo/ai-sdk is ${aiSdkVersion}. @knolo/mastra is ${mastraVersion} and is not published. @knolo/openai-agents is ${openaiAgentsVersion} and is not published. n8n-nodes-knolo is ${n8nNodesVersion} and is not published. @knolo/openclaw stays ${openclawVersion}. @knolo/box is 0.1.4. @knolo/evidence-gate is ${evidenceGateVersion}. @knolo/code is ${codeVersion}.`;
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  console.log(checkReleaseMetadata(defaultRoot));
}
