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
  {
    id: 'unchanged',
    family: 'lost_card',
    query: 'i lost my card',
    expectedIntent: 'lost_card',
  },
  {
    id: 'corrected-by-review',
    family: 'card_arrival',
    query: 'how long does card delivery take',
    expectedIntent: 'card_delivery_estimate',
  },
];

// Answers correctly when the prompt allows the expected label. Otherwise it
// follows the instruction and picks an allowed one.
function reply(prompt) {
  const allowed = /Allowed labels: (.*)/.exec(prompt)[1].split(', ');
  const { expectedIntent } = tasks.find(({ query }) => prompt.endsWith(query));
  return JSON.stringify({
    intent: allowed.includes(expectedIntent) ? expectedIntent : allowed[0],
  });
}

test('the intent benchmark offers every expected intent as a label', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'reflex-intent-labels-'));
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
        kind: 'production',
        taskType: 'intent-classification',
        source: { id: 'reviewed-intents', revision: 'r1', owner: 'knolo' },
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
      },
    });
    const report = JSON.parse(await readFile(reportPath, 'utf8'));
    for (const { id, all, responses } of report.runs[0].variants) {
      assert.deepEqual(
        responses.map(({ taskId, predictedIntent }) => [
          taskId,
          predictedIntent,
        ]),
        [
          ['corrected-by-review', 'card_delivery_estimate'],
          ['unchanged', 'lost_card'],
        ],
        id
      );
      assert.equal(all.failures, 0, id);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
