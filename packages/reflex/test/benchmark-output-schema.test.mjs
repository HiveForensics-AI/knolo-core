import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const scriptPath = fileURLToPath(
  new URL('../scripts/benchmark-local.mjs', import.meta.url)
);

const tasks = [
  { id: 'plain-json', family: 'card_arrival', query: 'when will my card come' },
  { id: 'fenced-json', family: 'lost_card', query: 'i lost my card' },
  { id: 'extra-field', family: 'pin_blocked', query: 'my card pin is blocked' },
].map((task) => ({ ...task, expectedIntent: task.family }));

function reply(prompt) {
  const task = tasks.find(({ query }) => prompt.endsWith(query));
  const json = JSON.stringify({
    intent: task.expectedIntent,
    ...(task.id === 'extra-field' ? { note: 'not in the schema' } : {}),
  });
  return task.id === 'fenced-json' ? `\`\`\`json\n${json}\n\`\`\`` : json;
}

test('REFLEX_VALIDATE_OUTPUT checks the JSON value in the model text', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'reflex-output-schema-'));
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({ response: reply(JSON.parse(body).prompt) })
      );
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const tasksPath = path.join(dir, 'tasks.json');
    const reportPath = path.join(dir, 'report.json');
    await writeFile(
      tasksPath,
      JSON.stringify({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'public-seed',
        taskType: 'intent-classification',
        source: { name: 'output-schema-fixture' },
        tasks,
      })
    );
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith('REFLEX_'))
    );
    await execFileAsync(process.execPath, [scriptPath, reportPath], {
      env: {
        ...env,
        OLLAMA_ENDPOINT: `http://127.0.0.1:${server.address().port}`,
        REFLEX_MODELS: 'mock-model',
        REFLEX_TASKS_FILE: tasksPath,
        REFLEX_VALIDATE_OUTPUT: '1',
      },
    });
    const report = JSON.parse(await readFile(reportPath, 'utf8'));
    for (const { id, all } of report.runs[0].variants) {
      assert.equal(all.answeredTasks, 3, id);
      // Only the reply with the undeclared field breaks the schema. The plain
      // variant has no bundle, so it has no schema to break.
      const schemaFailures = id === 'plain' ? 0 : 1;
      assert.equal(all.outputValidationFailures, schemaFailures, id);
      assert.equal(all.failures, schemaFailures, id);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
