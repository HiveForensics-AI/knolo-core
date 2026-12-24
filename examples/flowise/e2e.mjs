import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

// Run only in the fresh, network-isolated Flowise container from e2e.sh.
if (process.env.KNOLO_FLOWISE_E2E !== 'isolated')
  throw Error('Run bash examples/flowise/e2e.sh');
const base = 'http://127.0.0.1:3000/api/v1/';
for (let i = 0; i < 90; i++) {
  if (
    await fetch(base + 'ping')
      .then((r) => r.ok)
      .catch(() => false)
  )
    break;
  await delay(1000);
}
let cookie = '';
async function api(path, body) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      cookie,
      'Content-Type': 'application/json',
      'x-request-from': 'internal',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (path === 'auth/login')
    cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
  const value = await res.text();
  if (!res.ok) throw Error(path + ' ' + res.status + ' ' + value.slice(0, 500));
  return JSON.parse(value);
}
const email = 'owner@example.test',
  password = 'Kn1!' + crypto.randomUUID();
await api('account/register', {
  user: { name: 'Test Owner', email, credential: password },
});
await api('auth/login', { email, password });
assert.equal((await api('version')).version, '3.1.4');
const graph = JSON.parse(fs.readFileSync('/test/chatflow.json'));
const original = JSON.parse(fs.readFileSync('/test/fixture/knolo-mcp.json'));
const mount = original.mounts[0];
mount.path = '/test/fixture/support.v5';
mount.policyPath = '/test/fixture/policy.json';
original.auditDir = '/tmp/audit';
fs.mkdirSync(original.auditDir);
fs.mkdirSync('/absolute', { recursive: true });
let calls, result, offered;
const model = http.createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const { messages, tools, model } = JSON.parse(raw);
  const last = messages.at(-1);
  calls++;
  const message = { role: 'assistant', content: '' };
  if (last.role === 'tool') {
    result = last.content;
    message.content = result;
  } else {
    offered = tools?.map((t) => t.function.name).sort();
    message.tool_calls = [
      {
        function: {
          name: 'knolo_search',
          arguments: { query: 'enterprise refunds' },
        },
      },
    ];
  }
  res.setHeader('content-type', 'application/json');
  res.end(
    JSON.stringify({
      model,
      created_at: new Date().toISOString(),
      message,
      done: true,
      done_reason: 'stop',
      eval_count: 1,
      prompt_eval_count: 1,
    }) + '\n'
  );
});
model.listen(11434, '127.0.0.1');
try {
  const mcp = graph.nodes.find((n) => n.data.name === 'customMCP').data;
  const listActions = () =>
    api('node-load-method/customMCP', { ...mcp, loadMethod: 'listActions' });
  const invalid = structuredClone(original);
  invalid.mounts[0].sha256 = '0'.repeat(64);
  fs.writeFileSync('/absolute/knolo-mcp.json', JSON.stringify(invalid));
  assert.deepEqual(
    (await listActions()).map((a) => a.name),
    ['error']
  );
  assert.deepEqual(fs.readdirSync(original.auditDir), []);
  console.log('Passed wrong pin');
  for (const scenario of ['search', 'ACCESS_DENIED', 'AUDIT_UNAVAILABLE']) {
    calls = 0;
    result = undefined;
    offered = undefined;
    const config = structuredClone(original);
    if (scenario === 'ACCESS_DENIED') config.mounts[0].principal = 'mcp:other';
    if (scenario === 'AUDIT_UNAVAILABLE')
      config.auditDir = '/test/fixture/support.v5/audit';
    fs.writeFileSync('/absolute/knolo-mcp.json', JSON.stringify(config));
    if (scenario === 'search') {
      const actions = await listActions();
      assert.deepEqual(
        actions.map((a) => a.name).sort(),
        mcp.inputs.mcpActions
      );
    }
    const flow = await api('chatflows', {
      name: 'Knolo ' + scenario,
      flowData: JSON.stringify(graph),
      type: 'CHATFLOW',
    });
    const saved = await api('chatflows/' + flow.id);
    assert.deepEqual(JSON.parse(saved.flowData), graph);
    const prediction = await api('prediction/' + flow.id, {
      question: 'Search for enterprise refunds',
      streaming: false,
    });
    assert.equal(calls, 2);
    assert.deepEqual(offered, [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);
    if (scenario === 'search') {
      assert.match(result, /Annual enterprise refunds/);
      assert.ok(result.includes(mount.stateRoot));
      assert.match(prediction.text, /Annual enterprise refunds/);
      const [receipt] = fs.readdirSync(original.auditDir);
      assert.match(receipt, /^qr_.*\.json$/);
      assert.ok(result.includes(receipt.slice(0, -5)));
    } else {
      assert.ok(result.includes(scenario));
      assert.ok(prediction.text.includes(scenario));
      assert.doesNotMatch(result, /Annual enterprise refunds/);
    }
    assert.equal(fs.readdirSync(original.auditDir).length, 1);
    console.log('Passed', scenario);
  }
} finally {
  model.close();
}
