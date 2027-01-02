// Offline smoke test. No model, no network beyond loopback.
// Usage: node --test scripts/smoke.mjs
// Set MCP_LAB_PYTHON to a Python with mcp==2.4.1 to include the Python lab.
import assert from 'node:assert/strict';
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { cases } from '../lab/cases.mjs';
import { observe, recorded } from '../lab/run.mjs';
import { buildPack } from './build.mjs';
import {
  bins,
  firstText,
  imagePath,
  pinPath,
  policyPath,
  proofDir,
  readJson,
  root,
  run,
  runNode,
  sha256,
  withKnolo,
  writeMcpConfig,
} from './lib.mjs';
import { prove, QUERY, writeTamperedImage } from './prove.mjs';

const pin = readJson(pinPath);
const committedReceipt = path.join(proofDir, 'receipts/search.receipt.json');

function tempDir(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mcp-diag-smoke-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const search = (client, query) =>
  client.callTool({ name: 'knolo_search', arguments: { query, limit: 3 } });

describe('mcp-transport-diagnostics', { concurrency: 4 }, () => {
  test('rebuilding from knowledge/ gives the committed bytes', async (t) => {
    const out = tempDir(t);
    assert.deepEqual(await buildPack(out), pin);
    assert.deepEqual(
      readFileSync(path.join(out, 'files.v5')),
      readFileSync(imagePath)
    );
    assert.deepEqual(
      readJson(path.join(out, 'policy.json')),
      readJson(policyPath)
    );
    assert.deepEqual(pin.exportFindings, []);
  });

  test('the image matches its pin and verifies', async () => {
    assert.equal(sha256(readFileSync(imagePath)), pin.sha256);
    const result = await runNode(bins.cli, ['verify', imagePath]);
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.verified, true);
    assert.equal(report.stateRoot, pin.stateRoot);
  });

  test('error text finds the matching document', async (t) => {
    const dir = tempDir(t);
    const config = writeMcpConfig(path.join(dir, 'knolo-mcp.json'), {
      auditDir: path.join(dir, 'audit'),
    });
    const expected = {
      'spawn ENOENT': '02-server-configuration.md',
      'silent downgrade': '03-python-integration.md',
      versionNegotiation: '04-nodejs-integration.md',
      'receipt integrity provenance': '05-image-verification.md',
      IMAGE_INVALID: '05-image-verification.md',
      'Input validation error': '06-tool-troubleshooting.md',
      HeaderMismatch: '07-diagnostic-playbooks.md',
      'HTTP client stdio server': '01-mcp-transports.md',
    };
    await withKnolo(config, async (client) => {
      for (const [query, file] of Object.entries(expected)) {
        const { hits } = JSON.parse(firstText(await search(client, query)));
        // Equal matches are ordered by object id, which changes with every
        // edit. Any of the three returned hits will do.
        const sources = hits.map((hit) => hit.excerpt.split('\n', 1)[0]);
        assert.ok(sources.includes(`source: knowledge/${file}`), query);
      }
    });
  });

  test('search, get, verify, export, verify and cite a new receipt', async (t) => {
    const { session, verify, cite, rejections } = await prove(tempDir(t));
    assert.equal(session.passage.objectId, session.hit.objectId);
    assert.ok(session.passage.content.startsWith(session.hit.excerpt));
    assert.equal(session.verified[0].valid, true);

    assert.equal(verify.ok, true);
    assert.equal(verify.receiptId, session.hit.receiptId);
    assert.equal(verify.byteSha256, pin.sha256);
    assert.equal(verify.stateRoot, pin.stateRoot);
    assert.equal(verify.redactedCaller, true);
    assert.deepEqual(cite.pack, {
      byteSha256: pin.sha256,
      stateRoot: pin.stateRoot,
    });

    assert.equal(Object.keys(rejections).length, 4);
    for (const [label, { exitCode, stdout }] of Object.entries(rejections)) {
      assert.notEqual(exitCode, 0, label);
      assert.equal(stdout, '', label);
    }
    assert.deepEqual(
      rejections,
      readJson(path.join(proofDir, 'rejections.json'))
    );
  });

  test('the committed receipt still verifies and cites', async () => {
    for (const command of ['verify', 'cite']) {
      const result = await runNode(bins.cli, [
        ...['receipt', command, committedReceipt, '--pack', imagePath],
      ]);
      assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(
        JSON.parse(result.stdout),
        readJson(path.join(proofDir, `${command}-output.json`))
      );
    }
    assert.ok(readFileSync(committedReceipt, 'utf8').includes(QUERY));
  });

  test('a swapped image stops a running server from answering', async (t) => {
    const dir = tempDir(t);
    const mounted = path.join(dir, 'files.v5');
    copyFileSync(imagePath, mounted);
    const config = writeMcpConfig(path.join(dir, 'knolo-mcp.json'), {
      auditDir: path.join(dir, 'audit'),
      mount: { path: mounted },
    });
    await withKnolo(config, async (client) => {
      const before = await search(client, QUERY);
      assert.notEqual(before.isError, true);

      writeTamperedImage(mounted);
      const during = await search(client, QUERY);
      assert.equal(during.isError, true);
      assert.match(firstText(during), /^IMAGE_INVALID: /u);

      const [hit] = JSON.parse(firstText(before)).hits;
      copyFileSync(imagePath, mounted);
      const stale = await client.callTool({
        name: 'knolo_get',
        arguments: {
          imageId: hit.imageId,
          objectId: hit.objectId,
          stateRoot: `sha256-${'0'.repeat(64)}`,
        },
      });
      assert.match(firstText(stale), /^STATE_ROOT_MISMATCH: /u);
    });
  });

  test('an unusable audit directory blocks search until it is repaired', async (t) => {
    const dir = tempDir(t);
    const auditDir = path.join(dir, 'audit');
    const config = writeMcpConfig(path.join(dir, 'knolo-mcp.json'), {
      auditDir,
    });
    await withKnolo(config, async (client) => {
      rmSync(auditDir, { recursive: true, force: true });
      writeFileSync(auditDir, 'not a directory');
      const status = await client.callTool({ name: 'knolo_status' });
      assert.notEqual(status.isError, true);
      const blocked = await search(client, QUERY);
      assert.equal(blocked.isError, true);
      assert.match(firstText(blocked), /^AUDIT_UNAVAILABLE: /u);

      rmSync(auditDir);
      const repaired = await search(client, QUERY);
      assert.notEqual(repaired.isError, true, firstText(repaired));
      assert.equal(readdirSync(auditDir).length, 1);
    });
  });

  test('every documented fault still behaves as recorded', async () => {
    assert.deepEqual(await observe(), recorded());
  });

  test('documents and lab cases refer to each other', () => {
    const cited = new Set();
    for (const name of readdirSync(path.join(root, 'knowledge'))) {
      const text = readFileSync(path.join(root, 'knowledge', name), 'utf8');
      for (const [, list] of text.matchAll(/^Lab: (.+)$/gmu)) {
        for (const [, id] of list.matchAll(/`([^`]+)`/gu)) cited.add(id);
      }
    }
    assert.deepEqual([...cited].sort(), Object.keys(cases).sort());
  });

  test('the README shows the current pin', () => {
    const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
    assert.ok(readme.includes(pin.sha256));
    assert.ok(readme.includes(pin.stateRoot));
  });

  const python = process.env.MCP_LAB_PYTHON;
  test(
    'Python client results',
    { skip: !python && 'MCP_LAB_PYTHON unset' },
    async () => {
      const result = await run(python, [path.join(root, 'python/observe.py')]);
      assert.equal(result.code, 0, result.stdout + result.stderr);
    }
  );
});
