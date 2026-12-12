import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { KnoloPluginError } from '@knolo/tools';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import {
  BoundedFileReadError,
  readBoundedRegularFile,
} from '../dist/bounded-read.js';
import {
  createKnoloMcp,
  loadKnoloMcpConfigFile,
  openKnoloMcp,
} from '../dist/index.js';

const encoder = new TextEncoder();

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function allowPolicy() {
  return {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
}

async function stampFile(filePath, offsetMs) {
  const when = new Date(Date.now() + offsetMs);
  await utimes(filePath, when, when);
}

async function call(client, name, args) {
  return client.callTool({ name, arguments: args });
}

function textOf(result) {
  return result.content
    .filter((entry) => entry.type === 'text')
    .map((entry) => entry.text)
    .join('\n');
}

async function buildMinimalKarFixture(root) {
  const policy = allowPolicy();
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: { source: 'policy.txt' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Monthly enterprise plans are available within 14 days.'
        ),
        meta: { source: 'plans.txt' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));

  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  refund:
    label: Refund
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: refund
bindings:
  - concept: refund
    evidence: policy
    requirements:
      - refund-allowed
requirements:
  - refund-allowed
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  const graphPath = path.join(root, 'support.kar.json');
  await writeFile(graphPath, graphBytes);

  return {
    image,
    imagePath,
    policyPath,
    graphPath,
    graphBytes,
    graphSha256: hash(graphBytes),
  };
}

test('loadKnoloMcpConfigFile rejects oversized configs, directories, and invalid UTF-8 fail-closed', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-cfg-bounds-'));
  try {
    // 1. Directory path instead of regular file.
    const cfgDir = path.join(root, 'config-dir');
    await mkdir(cfgDir);
    await assert.rejects(
      loadKnoloMcpConfigFile(cfgDir),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );

    // 2. Oversized config file (> 1 MiB).
    const hugeConfig = path.join(root, 'huge.json');
    await writeFile(hugeConfig, `{"pad":"${'a'.repeat(1024 * 1024 + 64)}"}\n`);
    await assert.rejects(
      loadKnoloMcpConfigFile(hugeConfig),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /no larger than/i.test(error.message)
    );

    // 3. Invalid UTF-8 bytes inside JSON string.
    const badUtf8 = path.join(root, 'bad-utf8.json');
    await writeFile(
      badUtf8,
      Buffer.concat([
        Buffer.from('{"sessionId":"'),
        Buffer.from([0xff, 0xfe]),
        Buffer.from('"}\n'),
      ])
    );
    await assert.rejects(
      loadKnoloMcpConfigFile(badUtf8),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /UTF-8/i.test(error.message)
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('pinConfiguredGraphs rejects oversized graphs, non-files, invalid UTF-8, and enforces startup maxImageBytes across live refresh', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-graph-bounds-'));
  try {
    const base = await buildMinimalKarFixture(root);

    // 1. Graph larger than maxImageBytes (while image itself fits).
    const maxImageBytes =
      Math.max(base.image.bytes.byteLength, base.graphBytes.byteLength) + 128;
    const paddedGraph = Buffer.from(
      `${JSON.stringify({ pad: 'a'.repeat(maxImageBytes + 256) })}\n`
    );
    const oversizedPath = path.join(root, 'oversized.kar.json');
    await writeFile(oversizedPath, paddedGraph);
    await assert.rejects(
      createKnoloMcp({
        agentId: 'mcp',
        auditDir: path.join(root, 'audit-oversized'),
        maxImageBytes,
        mounts: [
          {
            id: 'support',
            path: base.imagePath,
            sha256: hash(base.image.bytes),
            stateRoot: base.image.stateRoot,
            policyPath: base.policyPath,
            agents: ['mcp'],
            principal: 'mcp:reader',
            kar: {
              graphPath: oversizedPath,
              graphSha256: hash(paddedGraph),
            },
          },
        ],
      }),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /no larger than/i.test(error.message)
    );

    // 2. Non-file graphPath (directory).
    const graphDir = path.join(root, 'graph-dir');
    await mkdir(graphDir);
    await assert.rejects(
      createKnoloMcp({
        agentId: 'mcp',
        auditDir: path.join(root, 'audit-dir'),
        mounts: [
          {
            id: 'support',
            path: base.imagePath,
            sha256: hash(base.image.bytes),
            stateRoot: base.image.stateRoot,
            policyPath: base.policyPath,
            agents: ['mcp'],
            principal: 'mcp:reader',
            kar: {
              graphPath: graphDir,
              graphSha256: 'a'.repeat(64),
            },
          },
        ],
      }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );

    // 3. Invalid UTF-8 bytes inside a JSON string with a matching SHA-256 pin.
    const invalidUtf8 = Buffer.concat([
      Buffer.from('{"note":"'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('"}\n'),
    ]);
    const invalidUtf8Path = path.join(root, 'invalid-utf8.kar.json');
    await writeFile(invalidUtf8Path, invalidUtf8);
    await assert.rejects(
      createKnoloMcp({
        agentId: 'mcp',
        auditDir: path.join(root, 'audit-utf8'),
        mounts: [
          {
            id: 'support',
            path: base.imagePath,
            sha256: hash(base.image.bytes),
            stateRoot: base.image.stateRoot,
            policyPath: base.policyPath,
            agents: ['mcp'],
            principal: 'mcp:reader',
            kar: {
              graphPath: invalidUtf8Path,
              graphSha256: hash(invalidUtf8),
            },
          },
        ],
      }),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /UTF-8/i.test(error.message)
    );

    // 4. Live refresh cannot loosen the startup maxImageBytes cap for KAR graphs.
    const configPath = path.join(root, 'knolo-mcp.json');
    const startupConfig = {
      agentId: 'mcp',
      auditDir: path.join(root, 'audit-refresh'),
      maxImageBytes,
      mounts: [
        {
          id: 'support',
          path: base.imagePath,
          sha256: hash(base.image.bytes),
          stateRoot: base.image.stateRoot,
          policyPath: base.policyPath,
          agents: ['mcp'],
          principal: 'mcp:reader',
          kar: {
            graphPath: base.graphPath,
            graphSha256: base.graphSha256,
          },
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(startupConfig)}\n`);
    const opened = await openKnoloMcp(configPath);
    const client = new Client({ name: 'knolo-mcp-test', version: '0.0.0' });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      client.connect(clientTransport),
      opened.server.connect(serverTransport),
    ]);
    try {
      const loosened = {
        ...startupConfig,
        maxImageBytes: 10 * 1024 * 1024,
        mounts: [
          {
            ...startupConfig.mounts[0],
            kar: {
              graphPath: oversizedPath,
              graphSha256: hash(paddedGraph),
            },
          },
        ],
      };
      await writeFile(configPath, `${JSON.stringify(loosened)}\n`);
      await stampFile(configPath, 5_000);

      const failed = await call(client, 'knolo_search', {
        query: 'enterprise refunds',
      });
      assert.equal(failed.isError, true);
      assert.match(textOf(failed), /^IMAGE_INVALID: .*no larger than/i);
    } finally {
      await client.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('KAR and Cortex tools bound proposition, question, result, dossier, and answer sizes without writing receipts', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-arg-bounds-'));
  try {
    const base = await buildMinimalKarFixture(root);
    const auditDir = path.join(root, 'audit');
    const opened = await createKnoloMcp({
      agentId: 'mcp',
      auditDir,
      mounts: [
        {
          id: 'support',
          path: base.imagePath,
          sha256: hash(base.image.bytes),
          stateRoot: base.image.stateRoot,
          policyPath: base.policyPath,
          agents: ['mcp'],
          principal: 'mcp:reader',
          kar: {
            graphPath: base.graphPath,
            graphSha256: base.graphSha256,
          },
        },
      ],
    });
    const client = new Client({ name: 'knolo-mcp-test', version: '0.0.0' });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      client.connect(clientTransport),
      opened.server.connect(serverTransport),
    ]);
    try {
      const hugeText = 'x'.repeat(70_000);
      const hugePayload = 'x'.repeat(2 * 1024 * 1024 + 64);

      const bigProp = await call(client, 'knolo_kar_evaluate', {
        mountId: 'support',
        proposition: hugeText,
        plan: { version: 1 },
      });
      assert.equal(bigProp.isError, true);
      assert.match(textOf(bigProp), /^QUERY_INVALID: /);

      const bigResult = await call(client, 'knolo_kar_verify', {
        mountId: 'support',
        proposition: 'Refunds are available',
        plan: { version: 1 },
        result: { blob: hugePayload },
      });
      assert.equal(bigResult.isError, true);
      assert.match(textOf(bigResult), /^QUERY_INVALID: /);

      const bigDossier = await call(client, 'knolo_kar_verify', {
        mountId: 'support',
        proposition: 'Refunds are available',
        plan: { version: 1 },
        dossier: {
          manifest: {},
          certificate: {},
          evidenceMarkdown: hugePayload,
        },
      });
      assert.equal(bigDossier.isError, true);
      assert.match(textOf(bigDossier), /^QUERY_INVALID: /);

      const bigQuestion = await call(client, 'knolo_cortex_verify', {
        mountId: 'support',
        question: hugeText,
        answer: { question: 'short' },
      });
      assert.equal(bigQuestion.isError, true);
      assert.match(textOf(bigQuestion), /^QUERY_INVALID: /);

      const bigEmbeddedQuestion = await call(client, 'knolo_cortex_verify', {
        mountId: 'support',
        answer: { question: hugeText },
      });
      assert.equal(bigEmbeddedQuestion.isError, true);
      assert.match(textOf(bigEmbeddedQuestion), /^QUERY_INVALID: /);

      const bigAnswer = await call(client, 'knolo_cortex_verify', {
        mountId: 'support',
        question: 'short',
        answer: { blob: hugePayload },
      });
      assert.equal(bigAnswer.isError, true);
      assert.match(textOf(bigAnswer), /^QUERY_INVALID: /);

      const receipts = await readdir(auditDir).catch(() => []);
      assert.equal(
        receipts.some((name) => name.startsWith('er_')),
        false
      );
    } finally {
      await client.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('readBoundedRegularFile reads from one descriptor and stops at maxBytes + 1 even if the file grows after stat', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-bounded-fd-'));
  try {
    // 1. Exact boundary (size === maxBytes) succeeds; maxBytes + 1 fails.
    const exactPath = path.join(root, 'exact.bin');
    const exactPayload = Buffer.alloc(1024, 0x61);
    await writeFile(exactPath, exactPayload);
    const readExact = await readBoundedRegularFile(exactPath, 1024, {
      notRegularFileMessage: 'not a file',
      tooLargeMessage: 'too large',
    });
    assert.deepEqual(Buffer.from(readExact), exactPayload);

    await assert.rejects(
      readBoundedRegularFile(exactPath, 1023, {
        notRegularFileMessage: 'not a file',
        tooLargeMessage: 'too large',
      }),
      (error) =>
        error instanceof BoundedFileReadError && error.code === 'TOO_LARGE'
    );

    // 2. Descriptor whose stat() reports a small size but streams 512 KiB
    // must abort after reading at most maxBytes + 1 bytes and close its handle.
    const maxBytes = 100 * 1024;
    const totalStreamBytes = 512 * 1024;
    let openCalls = 0;
    let totalBytesRead = 0;
    let closed = false;
    await assert.rejects(
      readBoundedRegularFile(path.join(root, 'growing.json'), maxBytes, {
        notRegularFileMessage: 'not a file',
        tooLargeMessage: 'too large',
        openFile: async () => {
          openCalls += 1;
          return {
            async stat() {
              return { isFile: () => true, size: 16n };
            },
            async read(buffer, offset, length) {
              const remaining = totalStreamBytes - totalBytesRead;
              const n = Math.min(length, remaining);
              buffer.fill(0x78, offset, offset + n);
              totalBytesRead += n;
              return { bytesRead: n };
            },
            async close() {
              closed = true;
            },
          };
        },
      }),
      (error) =>
        error instanceof BoundedFileReadError && error.code === 'TOO_LARGE'
    );
    assert.equal(openCalls, 1);
    assert.equal(closed, true);
    assert.ok(
      totalBytesRead <= maxBytes + 1,
      `expected bounded read <= ${maxBytes + 1} bytes, got ${totalBytesRead}`
    );

    // 3. EISDIR from open() maps to NOT_REGULAR_FILE.
    await assert.rejects(
      readBoundedRegularFile(path.join(root, 'dir'), 1024, {
        notRegularFileMessage: 'not a file',
        tooLargeMessage: 'too large',
        openFile: async () => {
          const err = new Error('EISDIR: illegal operation on a directory');
          err.code = 'EISDIR';
          throw err;
        },
      }),
      (error) =>
        error instanceof BoundedFileReadError &&
        error.code === 'NOT_REGULAR_FILE'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
