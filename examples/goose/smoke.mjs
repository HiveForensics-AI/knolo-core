// node examples/goose/smoke.mjs (after building the workspace)
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(
  process.env.KNOLO_REPO_ROOT || path.join(here, '../..')
);
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcp = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const pin = '@knolo/mcp@0.2.4';
const placeholder = '/absolute/knolo-mcp.json';
const tools = ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'];

// Parse only the shipped YAML layout. Consuming the entire file also
// rejects duplicate settings, a second extension or an extra document.
function parseExtension(source) {
  const lines = source.replace(/\r\n/g, '\n').trimEnd().split('\n');
  function field(prefix) {
    const line = lines.shift();
    assert.ok(
      line?.startsWith(prefix),
      'Expected "' + prefix + '" in config.yaml, got ' + line
    );
    return line.slice(prefix.length);
  }
  assert.equal(lines.shift(), 'extensions:');
  assert.equal(lines.shift(), '  knolo:');
  const extension = {
    type: field('    type: '),
    name: field('    name: '),
    cmd: field('    cmd: '),
  };
  const args = /^\['([^']+)', '([^']+)'\]$/.exec(field('    args: '));
  assert.ok(args, 'Expected two single-quoted arguments');
  extension.args = args.slice(1);
  assert.equal(lines.shift(), '    envs:');
  extension.envs = { KNOLO_MCP_CONFIG: field('      KNOLO_MCP_CONFIG: ') };
  extension.enabled = field('    enabled: ') === 'true';
  assert.deepEqual(lines, []);
  assert.deepEqual(extension, {
    type: 'stdio',
    name: 'knolo',
    cmd: 'npx',
    args: ['-y', pin],
    envs: { KNOLO_MCP_CONFIG: placeholder },
    enabled: true,
  });
  return extension;
}

const yaml = readFileSync(path.join(here, 'config.yaml'), 'utf8');
const server = parseExtension(yaml);
const mutations = [
  ['extensions:', 'mcpServers:'],
  ['  knolo:', '  other:'],
  ['type: stdio', 'type: streamable_http'],
  ['name: knolo', 'name: other'],
  ['cmd: npx', 'command: npx'],
  ['cmd: npx', 'cmd: node'],
  [pin, '@knolo/mcp@latest'],
  ["'-y'", "'-y', '--extra'"],
  ['envs:', 'env:'],
  ['KNOLO_MCP_CONFIG', 'KNOLO_CONFIG'],
  [placeholder, 'knolo-mcp.json'],
  ['enabled: true', 'enabled: false'],
  ['enabled: true', 'enabled: true\n    enabled: true'],
];
for (const [before, after] of mutations) {
  const fixture = yaml.replace(before, after);
  assert.notEqual(fixture, yaml);
  assert.throws(() => parseExtension(fixture), assert.AssertionError, after);
}
const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);
const dir = mkdtempSync(path.join(tmpdir(), 'knolo-goose-'));
const file = (name) => path.join(dir, name);
const read = (name) => JSON.parse(readFileSync(name, 'utf8'));
const save = (name, data) => writeFileSync(name, JSON.stringify(data));
const config = file('knolo-mcp.json');
const imageId = 'goose-demo';
const imagePath = file('demo.v5');
const auditDir = file('audit');
// Substitute the local executable for "npx -y <package>". Keep server
// arguments and apply the same environment mapping as Goose.
const args = [mcp, ...server.args.slice(2)];
function options(value) {
  const env = { ...process.env };
  for (const [key, setting] of Object.entries(server.envs)) {
    env[key] = setting === placeholder ? value : setting;
  }
  return { cwd: dir, env };
}

function makeFixture() {
  const principal = 'mcp:reader';
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  };
  const image = core.createKnowledgeImageV5({
    policy,
    objects: [
      'Goose can launch a local stdio extension.',
      'A query receipt binds the search result to a pinned image.',
    ].map((text, index) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { namespace: 'goose', source: `note-${index}.md` },
    })),
  });
  const mount = {
    id: imageId,
    path: imagePath,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath: file('policy.json'),
    agents: ['goose'],
    principal,
  };
  mkdirSync(auditDir);
  writeFileSync(imagePath, image.bytes);
  save(mount.policyPath, policy);
  save(config, { agentId: 'goose', auditDir, mounts: [mount] });
  return mount;
}

function refuseStartup(value, pattern) {
  const result = spawnSync(process.execPath, args, {
    ...options(value),
    encoding: 'utf8',
    input: '',
    timeout: 15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, pattern);
}

// One request at a time. A deadline also covers a server that never exits.
async function exercise(mount) {
  const child = spawn(process.execPath, args, {
    ...options(config),
    timeout: 30000,
  });
  const closed = new Promise((resolve) => child.once('close', resolve));
  let diagnostics = '';
  child.stderr.setEncoding('utf8').on('data', (data) => {
    diagnostics += data;
  });
  child.on('error', (error) => {
    diagnostics += error.message;
  });
  child.stdin.on('error', (error) => {
    diagnostics += error.message;
  });
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  const send = (message) =>
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  let next = 0;
  async function request(method, params) {
    const id = ++next;
    send({ id, method, params });
    const line = await lines.next();
    assert.ok(!line.done, `Server closed during ${method}: ${diagnostics}`);
    const response = JSON.parse(line.value);
    assert.equal(response.jsonrpc, '2.0');
    assert.equal(response.id, id);
    assert.equal(response.error, undefined, JSON.stringify(response.error));
    return response.result;
  }
  async function call(name, input = {}, error) {
    const result = await request('tools/call', { name, arguments: input });
    const text = result.content.map((item) => item.text).join('\n');
    assert.equal(Boolean(result.isError), Boolean(error), text);
    if (error) return assert.match(text, error);
    return result.structuredContent ?? JSON.parse(text);
  }
  try {
    const init = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'goose-smoke', version: '1.0.0' },
    });
    assert.equal(init.serverInfo.name, 'knolo');
    send({ method: 'notifications/initialized' });
    const listed = await request('tools/list', {});
    assert.deepEqual(listed.tools.map((t) => t.name).sort(), tools);
    for (const t of listed.tools)
      assert.equal(t.annotations.readOnlyHint, true);
    const status = await call('knolo_status');
    assert.deepEqual(
      status.mounts.map((m) => [m.imageId, m.stateRoot]),
      [[imageId, mount.stateRoot]]
    );
    const search = await call('knolo_search', {
      query: 'query receipt',
      imageIds: [imageId],
      limit: 2,
    });
    assert.equal(search.hits.length, 1);
    assert.equal(search.receipts.length, 1);
    const [hit] = search.hits;
    assert.equal(hit.stateRoot, mount.stateRoot);
    assert.equal(hit.receiptId, search.receipts[0].receiptId);
    assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
    const receipt = read(path.join(auditDir, hit.receiptId + '.json'));
    assert.equal(receipt.receiptId, hit.receiptId);
    assert.equal(receipt.caller.agentId, 'goose');
    const got = await call('knolo_get', {
      imageId,
      objectId: hit.objectId,
      stateRoot: hit.stateRoot,
    });
    assert.equal(got.objectId, hit.objectId);
    assert.match(got.content, /binds the search result/);
    const { results } = await call('knolo_verify', { imageId });
    assert.equal(results[0].valid, true);
    assert.equal(results[0].byteSha256, mount.sha256);
    assert.equal(results[0].stateRoot, mount.stateRoot);
    // A size change triggers reload even on coarse timestamp filesystems.
    const original = readFileSync(imagePath);
    appendFileSync(imagePath, '!');
    await call('knolo_verify', { imageId }, /IMAGE_INVALID/);
    writeFileSync(imagePath, original);
    assert.equal(
      (await call('knolo_verify', { imageId })).results[0].valid,
      true
    );
    return hit.receiptId;
  } finally {
    child.stdin.end();
    const timer = setTimeout(() => child.kill(), 3000);
    const code = await closed;
    clearTimeout(timer);
    assert.equal(code, 0, diagnostics);
  }
}

function receipt(args, expected = 0) {
  const run = spawnSync(process.execPath, [cli, 'receipt', ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(run.error);
  assert.equal(run.status, expected, run.stderr + run.stdout);
  return expected ? run.stderr : JSON.parse(run.stdout);
}

try {
  const mount = makeFixture();
  save(file('invalid.json'), { mounts: [] });
  refuseStartup(file('invalid.json'), /IMAGE_INVALID/);
  refuseStartup('knolo-mcp.json', /must be absolute/);
  refuseStartup(file('missing.json'), /IMAGE_UNAVAILABLE/);
  for (const [key, value, pattern] of [
    ['sha256', '0'.repeat(64), /SHA-256 pin/],
    ['stateRoot', 'sha256-' + '0'.repeat(64), /state-root pin/],
  ]) {
    const bad = read(config);
    bad.mounts[0][key] = value;
    save(file('wrong.json'), bad);
    refuseStartup(file('wrong.json'), pattern);
  }
  const id = await exercise(mount);
  const bundle = file('redacted.json');
  assert.equal(
    receipt(['export', id, '--config', config, '--redact', '--out', bundle]).ok,
    true
  );
  const data = read(bundle);
  assert.equal(data.redacted.caller, true);
  assert.equal(data.receipt.caller, undefined);
  assert.equal(data.receipt.recordDigest, undefined);
  const verify = receipt(['verify', bundle, '--pack', imagePath]);
  assert.equal(verify.ok, true);
  assert.equal(verify.receiptId, id);
  assert.equal(verify.byteSha256, mount.sha256);
  assert.equal(verify.stateRoot, mount.stateRoot);
  assert.equal(verify.redactedCaller, true);
  const answer = receipt(['cite', bundle, '--pack', imagePath]);
  assert.equal(answer.version, 'knolo-verified-answer-v1');
  assert.equal(answer.pack.stateRoot, mount.stateRoot);
  assert.equal(
    answer.bundleSha256,
    'sha256-' + createHash('sha256').update(readFileSync(bundle)).digest('hex')
  );
  data.receipt.queryResult.plan.textQuery.terms = [
    { text: 'changed', phrase: false },
  ];
  save(bundle, data);
  for (const action of ['verify', 'cite']) {
    assert.match(
      receipt([action, bundle, '--pack', imagePath], 1),
      /query result mismatch/
    );
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('Goose | ' + server.args[1] + ' | stdio | KNOLO_MCP_CONFIG');
console.log('PASS rejected ' + mutations.length + ' mutated YAML fixtures');
console.log('PASS read-only tools: ' + tools.join(', '));
console.log(
  'PASS startup rejected relative, missing and invalid configs and both wrong pins'
);
console.log('PASS live image change rejected, original image restored');
console.log(
  'PASS redacted receipt verified and cited, edited query rejected by both'
);
