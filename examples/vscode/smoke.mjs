// Offline smoke test: validates the VS Code mcp.json schema shape, then
// starts the local @knolo/mcp server against the pinned glama demo fixture
// and checks the MCP initialize + tools/list handshake. No network, no API key.
import { spawn } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const example = JSON.parse(
  await readFile(path.join(here, '.vscode/mcp.json'), 'utf8')
);
const server = example.servers?.knolo;
if (!server || server.type !== 'stdio' || server.command !== 'npx') {
  throw new Error('VS Code example must define a stdio npx server named knolo');
}
const configFlag = server.args.indexOf('--config');
if (configFlag < 0 || !path.isAbsolute(server.args[configFlag + 1])) {
  throw new Error('VS Code example config path must be absolute');
}
if (!server.args.some((a) => a.startsWith('@knolo/mcp@'))) {
  throw new Error('VS Code example must pin @knolo/mcp');
}

const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(await readFile(path.join(demoDir, 'pins.json'), 'utf8'));
const auditDir = '/tmp/knolo-vscode-audit';
await mkdir(auditDir, { recursive: true });
const configPath = path.join(auditDir, 'knolo-mcp.json');
await writeFile(configPath, `${JSON.stringify({
  agentId: 'mcp',
  auditDir,
  mounts: [{
    id: 'glama-demo',
    path: path.join(demoDir, 'demo.v5'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.join(demoDir, 'policy.json'),
    agents: ['mcp'],
    principal: 'mcp:reader',
  }],
})}\n`);

// Prefer the local build (repo CI); fall back to the published package so
// the smoke also runs from a fresh clone. Note the bin name differs from the
// package name, so npx needs `-p @knolo/mcp@<ver> knolo-mcp`.
const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const dist = path.join(repoRoot, 'packages/mcp/dist/cli.js');
const built = await access(dist).then(() => true, () => false);
const [cmd, cmdArgs] = built
  ? [process.execPath, [bin, '--config', configPath]]
  : ['npx', ['-y', '-p', '@knolo/mcp@0.2.5', 'knolo-mcp', '--config', configPath]];
const child = spawn(cmd, cmdArgs, {
  cwd: auditDir,
  stdio: ['pipe', 'pipe', 'inherit'],
});
const send = (msg) => child.stdin.write(`${JSON.stringify(msg)}\n`);
let buf = '';
const replies = new Map();
child.stdout.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id !== undefined) replies.set(msg.id, msg);
  }
});
const waitFor = async (id) => {
  for (let n = 0; n < 100; n++) {
    if (replies.has(id)) return replies.get(id);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timeout waiting for MCP reply id=${id}`);
};
try {
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
    protocolVersion: '2024-11-05', capabilities: {},
    clientInfo: { name: 'vscode-example-smoke', version: '0.1.0' },
  }});
  const init = await waitFor(1);
  if (!init.result?.serverInfo) throw new Error('initialize returned no serverInfo');
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  const tools = (await waitFor(2)).result?.tools?.map((t) => t.name) ?? [];
  for (const name of ['knolo_search', 'knolo_get', 'knolo_verify', 'knolo_status']) {
    if (!tools.includes(name)) throw new Error(`missing tool ${name}; got ${tools}`);
  }
  console.log(`vscode smoke OK: tools=${tools.join(',')}`);
} finally {
  child.kill();
}
