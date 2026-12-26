import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runKnoloMcpBin } from '../bin/knolo-mcp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, '../bin/knolo-mcp.mjs');

test('runKnoloMcpBin catches sync throws, throwing failure reporters, and non-exiting zero/invalid exitCode', async () => {
  // Synchronous throw from start() is caught and sets exitCode = 1 if reporter returns.
  let reported = null;
  const procSync = { exitCode: 0 };
  await runKnoloMcpBin({
    start() {
      throw new Error('sync boom');
    },
    reportFailure(err) {
      reported = err;
    },
    proc: procSync,
  });
  assert.equal(reported?.message, 'sync boom');
  assert.equal(procSync.exitCode, 1);

  // If reportFailure itself throws, fallback writes to stderr and still enforces exitCode = 1.
  const stderrLines = [];
  const procReportThrows = { exitCode: -0 };
  await runKnoloMcpBin({
    async start() {
      throw new Error('async failure');
    },
    reportFailure() {
      throw new Error('reporter failed');
    },
    proc: procReportThrows,
    writeStderr(line) {
      stderrLines.push(line);
    },
  });
  assert.equal(procReportThrows.exitCode, 1);
  assert.equal(stderrLines.length, 1);
  assert.match(stderrLines[0], /knolo-mcp: reporter failed/);

  // Explicit non-zero safe integer exitCode set by reportFailure is preserved.
  const procCustomCode = { exitCode: undefined };
  await runKnoloMcpBin({
    async start() {
      throw new Error('custom');
    },
    reportFailure() {
      procCustomCode.exitCode = 2;
    },
    proc: procCustomCode,
  });
  assert.equal(procCustomCode.exitCode, 2);
});

test('knolo-mcp.mjs CLI entrypoint exits 0 on --help and 1 on invalid flags', () => {
  const helpRes = spawnSync(process.execPath, [BIN_PATH, '--help'], {
    encoding: 'utf8',
  });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stderr, /knolo-mcp --config/);

  const badRes = spawnSync(process.execPath, [BIN_PATH, '--bogus-flag'], {
    encoding: 'utf8',
  });
  assert.equal(badRes.status, 1);
  assert.match(badRes.stderr, /knolo-mcp: QUERY_INVALID/);
});
