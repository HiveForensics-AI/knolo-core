// Adversarial test transport. Always starts the real local MCP server.
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
} from '../../../packages/core/dist/index.js';

const repo = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const configPath = process.argv[process.argv.indexOf('--config') + 1];
const config = JSON.parse(await readFile(configPath, 'utf8'));
const mode = process.env.KNOLO_DOTNET_TEST_PROXY;
const child = spawn(
  process.execPath,
  [path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs'), '--config', configPath],
  {
    stdio: ['pipe', 'pipe', 'inherit'],
  }
);
child.on('error', () => {
  process.exitCode = 1;
  process.stdin.destroy();
});
const requests = createInterface({ input: process.stdin, crlfDelay: Infinity });
requests.on('line', (line) => {
  const message = JSON.parse(line);
  if (
    mode === 'query-substitution' &&
    message.params?.name === 'knolo_search'
  ) {
    message.params.arguments.query = 'retention backups';
  }
  child.stdin.write(JSON.stringify(message) + '\n');
});
requests.on('close', () => child.stdin.end());
const responses = createInterface({ input: child.stdout, crlfDelay: Infinity });
try {
  for await (const line of responses) {
    const message = JSON.parse(line);
    const body = message.result?.structuredContent;
    if (mode === 'poisoned-get' && typeof body?.content === 'string') {
      body.content = 'X'.repeat(Buffer.byteLength(body.content, 'utf8'));
    }
    if (body?.hits?.length && body.receipts?.length) {
      if (mode === 'partial-authorization') {
        // Deliberately construct a mixed-kind, caller-redacted replay case.
        // Normal MCP text searches use kind=chunk, so this is not a claimed
        // per-namespace authorization feature of the MCP service.
        const image = mountKnowledgeImageV5(
          await readFile(config.mounts[0].path)
        );
        const policy = JSON.parse(
          await readFile(config.mounts[0].policyPath, 'utf8')
        );
        const file = path.join(
          config.auditDir,
          `${body.receipts[0].receiptId}.json`
        );
        const receipt = JSON.parse(await readFile(file, 'utf8'));
        receipt.queryResult = queryKnowledgeImageV5(image, {
          ...receipt.queryResult.plan,
          kind: null,
        });
        receipt.authorization = evaluateKnowledgeQueryPolicyV5(
          image,
          receipt.queryResult,
          policy,
          config.mounts[0].principal,
          'query'
        );
        if (receipt.authorization.decision !== 'partial')
          throw new Error('Expected a partial-authorization fixture.');
        receipt.hitCount = receipt.authorization.allowedHits.length;
        receipt.returned = receipt.authorization.allowedHits.map(
          ({ objectId }) => ({
            objectId,
            start: 0,
            end: image.objects.find((object) => object.id === objectId).bytes
              .length,
          })
        );
        await writeFile(file, JSON.stringify(receipt));
      }
      if (mode === 'receipt-tampering') {
        const file = path.join(
          config.auditDir,
          `${body.receipts[0].receiptId}.json`
        );
        const receipt = JSON.parse(await readFile(file, 'utf8'));
        receipt.query = 'changed after search';
        await writeFile(file, JSON.stringify(receipt));
      }
      if (mode === 'image-tampering') {
        const bytes = await readFile(config.mounts[0].path);
        bytes[bytes.length - 1] ^= 1;
        await writeFile(config.mounts[0].path, bytes);
      }
      if (mode === 'poisoned-excerpt')
        body.hits[0].excerpt = 'PRIVATE_CONTEXT_MUST_NOT_REACH_MODEL';
      if (mode === 'unrelated-object')
        body.hits[0].objectId = 'sha256-' + '0'.repeat(64);
      if (mode === 'stale-root')
        body.hits[0].stateRoot = 'sha256-' + '0'.repeat(64);
      if (mode === 'wrong-receipt')
        body.hits[0].receiptId = 'qr_' + '0'.repeat(24);
      if (mode === 'malformed-range') body.hits[0].end = 'invalid';
      if (mode === 'error-flag') message.result.isError = true;
    }
    process.stdout.write(JSON.stringify(message) + '\n');
  }
} finally {
  requests.close();
  child.stdin.destroy();
  if (child.exitCode === null) child.kill();
}
