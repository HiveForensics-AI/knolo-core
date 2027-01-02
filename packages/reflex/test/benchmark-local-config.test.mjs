import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const scriptPath = fileURLToPath(
  new URL('../scripts/benchmark-local.mjs', import.meta.url)
);

function runScript(args, env = {}, cwd) {
  try {
    const stdout = execFileSync(process.execPath, [scriptPath, ...args], {
      cwd,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      status: error.status ?? 1,
      stdout: error.stdout?.toString() ?? '',
      stderr: error.stderr?.toString() ?? '',
    };
  }
}

test('benchmark-local rejects unknown flags, blank output paths, extra positional args, blank numeric env vars, and -0', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'reflex-bench-cfg-'));
  try {
    const out = path.join(dir, 'report.json');

    const badFlag = runScript(['--dry-run', '--bogus'], {}, dir);
    assert.notEqual(badFlag.status, 0, 'unknown flag should fail');

    const emptyOut = runScript(['--dry-run', ''], {}, dir);
    assert.notEqual(emptyOut.status, 0, 'empty output path should fail');
    assert.match(emptyOut.stderr, /non-empty/);

    const blankOut = runScript(['--dry-run', '   '], {}, dir);
    assert.notEqual(blankOut.status, 0, 'blank output path should fail');
    assert.match(blankOut.stderr, /non-empty/);

    const extraArg = runScript(
      ['--dry-run', out, path.join(dir, 'extra.json')],
      {},
      dir
    );
    assert.notEqual(extraArg.status, 0, 'extra positional arg should fail');

    for (const [key, value] of [
      ['REFLEX_TASK_LIMIT', ''],
      ['REFLEX_TASK_LIMIT', '   '],
      ['REFLEX_TASK_LIMIT', '-0'],
      ['REFLEX_MAX_INPUT_TOKENS', ''],
      ['REFLEX_TEMPERATURE', '   '],
      ['REFLEX_TEMPERATURE', '-0'],
      ['REFLEX_MRS_DEFAULT_CONTRIBUTION', ''],
      ['REFLEX_MRS_DEFAULT_CONTRIBUTION', '-0'],
      ['REFLEX_MRS_THRESHOLD', ''],
      ['REFLEX_MRS_THRESHOLD', '-0'],
      ['REFLEX_MRS_THRESHOLD', 'not-a-number'],
    ]) {
      const res = runScript(['--dry-run', out], { [key]: value }, dir);
      assert.notEqual(
        res.status,
        0,
        `${key}=${JSON.stringify(value)} should fail`
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark-local summarizes prototype-named task families without colliding with Object.prototype', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'reflex-bench-family-'));
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          response: 'Please identify the provider and approved recovery path.',
          eval_count: 8,
        })
      );
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const out = path.join(dir, 'report.json');
    const tasksFile = path.join(dir, 'tasks.json');
    writeFileSync(
      tasksFile,
      JSON.stringify([
        {
          id: 'proto-1',
          family: 'constructor',
          query: 'account recovery provider',
          expectation: {
            mode: 'clarify',
            requiredTerms: ['provider', 'recovery'],
          },
        },
        {
          id: 'proto-2',
          family: 'toString',
          query: 'account recovery provider',
          expectation: {
            mode: 'clarify',
            requiredTerms: ['provider', 'recovery'],
          },
        },
      ]),
      'utf8'
    );
    await execFileAsync(process.execPath, [scriptPath, out], {
      cwd: dir,
      env: {
        ...process.env,
        OLLAMA_ENDPOINT: `http://127.0.0.1:${port}`,
        REFLEX_TASKS_FILE: tasksFile,
        REFLEX_MODELS: 'mock-model',
      },
      encoding: 'utf8',
    });
    const report = JSON.parse(readFileSync(out, 'utf8'));
    const plain = report.runs[0].variants.find((v) => v.id === 'plain');
    assert.ok(plain, 'expected plain variant summary');
    assert.equal(plain.all.byFamily.constructor.total, 1);
    assert.equal(plain.all.byFamily.constructor.answered, 1);
    assert.equal(plain.all.byFamily.toString.total, 1);
    assert.equal(plain.all.byFamily.toString.answered, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark-local dry-run succeeds with valid configuration', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'reflex-bench-ok-'));
  try {
    const out = path.join(dir, 'report.json');
    const res = runScript(['--dry-run', out], { REFLEX_TASK_LIMIT: '2' }, dir);
    assert.equal(res.status, 0, res.stderr);
    const report = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(report.schema, 'knolo.reflex.benchmark/v2');
    assert.equal(report.modelInferenceRun, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
