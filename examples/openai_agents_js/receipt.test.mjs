// Exercise both SDK sessions and read the audit record named in stdout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';

const here = import.meta.dirname;
const prepare = path.resolve(here, '../google_adk_python/prepare-fixture.mjs');
const mcp = path.resolve(here, '../../packages/mcp/bin/knolo-mcp.mjs');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

for (const order of ['support only', 'empty first', 'empty last']) {
  test(`receipt for the quoted refund policy: ${order}`, (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'knolo-quote-'));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    const file = execFileSync(process.execPath, [prepare, dir], {
      encoding: 'utf8',
    }).trim();
    const config = read(file);
    const [support] = config.mounts;
    if (order !== 'support only') {
      // A valid second image that returns no hit for "enterprise refunds".
      const { bytes, stateRoot } = createKnowledgeImageV5({
        policy: read(support.policyPath),
        objects: [
          { kind: 'chunk', bytes: Buffer.from('Garden notes'), meta: {} },
        ],
      });
      const other = {
        ...support,
        id: 'garden',
        path: path.join(dir, 'garden.v5'),
        sha256: createHash('sha256').update(bytes).digest('hex'),
        stateRoot,
      };
      writeFileSync(other.path, bytes);
      config.mounts =
        order === 'empty first' ? [other, support] : [support, other];
      writeFileSync(file, JSON.stringify(config));
    }

    const stdout = execFileSync(
      process.execPath,
      ['--experimental-strip-types', path.join(here, 'smoke.ts')],
      {
        env: {
          ...process.env,
          KNOLO_MCP_CONFIG: file,
          KNOLO_MCP_COMMAND: process.execPath,
          KNOLO_MCP_ARGS: JSON.stringify([mcp]),
        },
        encoding: 'utf8',
        timeout: 60_000,
      }
    );
    const { receiptId, excerpt, quoteCheck, modelCalled } = JSON.parse(stdout);
    assert.equal(modelCalled, false);
    assert.equal(quoteCheck.originalMatches, true);
    assert.equal(quoteCheck.editedMatches, false);
    const record = read(path.join(config.auditDir, `${receiptId}.json`));
    assert.equal(record.imageId, support.id);
    assert.equal(record.stateRoot, support.stateRoot);
    assert.equal(record.returned.length, 1);
    assert.equal(record.returned[0].start, 0);
    assert.equal(record.returned[0].end, Buffer.byteLength(excerpt));
  });
}
