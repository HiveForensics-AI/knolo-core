import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const example = JSON.parse(
  await readFile(path.join(here, '.vscode/mcp.json'), 'utf8')
);
const server = example.servers.knolo;
if (server.type !== 'stdio') {
  throw new Error('VS Code example must use a stdio server');
}
if (server.command !== 'npx') {
  throw new Error('VS Code example must start npx');
}
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
if (configFlag < 0 || !path.isAbsolute(exampleConfig)) {
  throw new Error('VS Code config path must be absolute');
}
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);
const auditDir = await mkdtemp(path.join(tmpdir(), 'knolo-vscode-audit-'));
await mkdir(auditDir, { recursive: true });
const configPath = path.join(auditDir, 'knolo-mcp.json');
const config = {
  agentId: 'mcp',
  auditDir,
  mounts: [
    {
      id: 'glama-demo',
      path: path.join(demoDir, 'demo.v5'),
      sha256: pins.sha256,
      stateRoot: pins.stateRoot,
      policyPath: path.join(demoDir, 'policy.json'),
      agents: ['mcp'],
      principal: 'mcp:reader',
    },
  ],
};
await writeFile(configPath, `${JSON.stringify(config)}\n`);
const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const child = spawn(process.execPath, [bin, '--config', configPath], {
  cwd: repoRoot,
  stdio: 'inherit',
});
child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
