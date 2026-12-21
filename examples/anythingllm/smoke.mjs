import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const example = JSON.parse(
  await readFile(path.join(here, 'anythingllm_mcp_servers.json'), 'utf8')
);
const server = example.mcpServers.knolo;
if (server.command !== 'npx') {
  throw new Error('AnythingLLM example must start npx');
}
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
if (configFlag < 0 || !path.isAbsolute(exampleConfig)) {
  throw new Error('AnythingLLM config path must be absolute');
}
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);
const auditDir = path.join(tmpdir(), 'knolo-audit');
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
