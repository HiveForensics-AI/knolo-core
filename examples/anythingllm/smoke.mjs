import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
const auditDir = await mkdtemp(path.join(tmpdir(), 'knolo-audit-anythingllm-'));
let cleaned = false;
async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  await rm(auditDir, { recursive: true, force: true }).catch(() => {});
}
const configPath = path.join(auditDir, 'knolo-mcp.json');
try {
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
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
} catch (error) {
  await cleanup();
  throw error;
}
const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const child = spawn(process.execPath, [bin, '--config', configPath], {
  cwd: repoRoot,
  stdio: 'inherit',
});
let forwardingSignal = null;
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    forwardingSignal = sig;
    if (!child.killed) child.kill(sig);
  });
}
child.once('error', async (error) => {
  await cleanup();
  console.error(error);
  process.exit(1);
});
child.once('exit', async (code, signal) => {
  await cleanup();
  const exitSignal = signal ?? forwardingSignal;
  if (exitSignal) {
    process.kill(process.pid, exitSignal);
    return;
  }
  process.exit(code ?? 1);
});
