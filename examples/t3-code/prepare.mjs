// Print a T3 Code server definition. Only --demo creates files.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadKnoloMcpConfigFile } from '@knolo/mcp';

const [mode, input, ...extra] = process.argv.slice(2);
if (!['--demo', '--config'].includes(mode) || !input || extra.length) {
  console.error(
    'Usage: node examples/t3-code/prepare.mjs --demo <new-directory> | --config <file>'
  );
  process.exit(2);
}

const root = fileURLToPath(new URL('../../', import.meta.url));
const bin = path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
const target = path.resolve(input);
const configPath =
  mode === '--demo' ? path.join(target, 'knolo-mcp.json') : target;
// T3 expands environment references even in individual command arguments.
if ([process.execPath, bin, configPath].some((value) => value.includes('${'))) {
  console.error(
    'Choose paths without ${...} references. T3 Code would expand them.'
  );
  process.exit(2);
}

if (mode === '--demo') await writeDemo();
await loadKnoloMcpConfigFile(configPath);

// The next agent session may launch from a different worktree.
const server = {
  command: process.execPath,
  args: [bin, '--config', configPath],
};
console.log(JSON.stringify({ mcpServers: { 'knolo-local': server } }, null, 2));

async function writeDemo() {
  const demo = path.join(root, 'examples/glama');
  const auditDir = path.join(target, 'audit');
  const { sha256, stateRoot } = JSON.parse(
    await readFile(path.join(demo, 'pins.json'), 'utf8')
  );

  const config = {
    agentId: 't3-code',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demo, 'demo.v5'),
        sha256,
        stateRoot,
        policyPath: path.join(demo, 'policy.json'),
        agents: ['t3-code'],
        principal: 'mcp:reader',
      },
    ],
  };

  // Never reuse an existing directory, even if it looks empty.
  await mkdir(target, { mode: 0o700 });
  await mkdir(auditDir, { mode: 0o700 });
  await writeFile(configPath, JSON.stringify(config, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
}
