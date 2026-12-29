import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const sample = await readFile(path.join(here, 'librechat.yaml'), 'utf8');
if (!sample.includes('command: npx')) {
  throw new Error('LibreChat example must start npx');
}
const configMatch = sample.match(/KNOLO_MCP_CONFIG:\s*(\S+)/);
const exampleConfig = configMatch?.[1];
if (!exampleConfig || !path.isAbsolute(exampleConfig)) {
  throw new Error('LibreChat config path must be absolute');
}
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);
const auditDir = path.join(tmpdir(), 'knolo-audit-librechat');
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
