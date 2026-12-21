import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { checkSearch } from './verify.mjs';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const home = mkdtempSync(join(tmpdir(), 'ct-pack-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
const bin = (pkg, name) => join(root, 'packages', pkg, 'bin', name + '.mjs');
const run = (script, ...args) => execFileSync(process.execPath, [script, ...args], {
  cwd: root, env, encoding: 'utf8', timeout: 30000,
});
const box = bin('box', 'knolo-box');
const cli = process.argv[2] || bin('cli', 'knolo');
const config = join(home, 'box.json');
const skills = join(home, 'skills');
const out = join(home, 'verification');
mkdirSync(out);
mkdirSync(join(home, 'managed'));
run(fileURLToPath(new URL('prepare.mjs', import.meta.url)), skills);
run(box, 'init', '--config', config, '--skills', skills, '--managed-skills',
  join(home, 'managed'), '--agent', 'publisher');
run(box, 'build', '--config', config);
run(box, 'export', '--config', config, '--out', out, '--license', 'Apache-2.0');
const built = join(home, '.knolo', 'box');
const { sha256, stateRoot } = JSON.parse(readFileSync(join(built, 'pins.json'))).scopes.skills;
const recorded = JSON.parse(readFileSync(new URL('verification.json', import.meta.url)));
assert.equal(sha256, recorded.sha256);
assert.equal(stateRoot, recorded.stateRoot);
const pack = join(out, 'skills.v5');
const mount = join(home, 'mcp.json');
const agentId = 'ct-reader';
writeFileSync(mount, JSON.stringify({
  agentId, auditDir: join(home, 'audit'),
  mounts: [{ id: 'skills', path: pack, sha256, stateRoot, agents: [agentId],
    principal: 'box:reader', policyPath: join(built, 'policy.json') }],
}));
const server = spawn(process.execPath, [bin('mcp', 'knolo-mcp'), '--config', mount],
  { env, cwd: root, stdio: ['pipe', 'pipe', 'inherit'] });
const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
let seq = 0;
const send = data => server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n');
async function call(method, params) {
  const id = ++seq;
  send({ method, params, id });
  for (;;) {
    const line = await lines.next();
    if (line.done) throw new Error('Unexpected MCP exit');
    const response = JSON.parse(line.value);
    if (response.id !== id) continue;
    if (response.error || response.result?.isError) throw new Error(line.value);
    return response.result;
  }
}
const timer = setTimeout(() => server.kill(), 30000);
let receiptId;
try {
  await call('initialize', { protocolVersion: '2024-11-05', capabilities: {},
    clientInfo: { name: 'ct-reader', version: '1.0.0' } });
  send({ method: 'notifications/initialized' });
  receiptId = await checkSearch(async query => {
    const result = await call('tools/call', { name: 'knolo_search', arguments: { query, limit: 3 } });
    return result.structuredContent ?? JSON.parse(result.content[0].text);
  });
} finally {
  clearTimeout(timer);
  server.stdin.end();
  server.kill();
}
const receipt = join(out, 'search.receipt.json');
run(cli, 'receipt', 'export', receiptId, '--config', mount, '--redact', '--out', receipt);
console.log(JSON.stringify({ sha256, stateRoot, receiptId }));
const verify = JSON.parse(run(cli, 'receipt', 'verify', receipt, '--pack', pack));
assert.equal(verify.ok, true);
assert.equal(verify.decision, 'allow');
assert.equal(verify.integrity, 'record-and-replay');
assert.equal(verify.receiptId, receiptId);
const cite = JSON.parse(run(cli, 'receipt', 'cite', receipt, '--pack', pack));
assert.equal(cite.pack.byteSha256, sha256);
assert.equal(cite.pack.stateRoot, stateRoot);
console.log(JSON.stringify({ verify, cite }, null, 2));
console.log('Artifacts:', out);
