import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { build } from 'esbuild';
import { z } from 'zod';
import { readExcerpts } from './reader.mjs';

const [bundlePath, imagePath, digest] = process.argv.slice(2);
if (
  !bundlePath ||
  !imagePath ||
  !/^sha256-[0-9a-f]{64}$/.test(digest) ||
  process.argv.length !== 5
) {
  console.error(
    'Usage: node server.mjs <query.receipt.json> <image.v5> <bundleSha256>'
  );
  process.exit(2);
}

const uri = 'ui://knolo/returned-excerpts.html';
const template = await readFile(
  new URL('./reader.html', import.meta.url),
  'utf8'
);
const js = await build({
  entryPoints: [fileURLToPath(new URL('./view.mjs', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
  minify: true,
});
const html = template.replace('/* view */', () => js.outputFiles[0].text);

serveStdio(() => {
  const server = new McpServer({
    name: 'knolo-receipt-reader',
    version: '1.0.0',
  });
  registerAppResource(server, 'Knolo excerpts', uri, {}, async () => ({
    contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: html }],
  }));
  registerAppTool(
    server,
    'review_knolo_receipt',
    {
      description:
        'Replay the configured Knolo query receipt. The reader shows the recorded excerpts.',
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: uri } },
    },
    async () => {
      try {
        const [json, bytes] = await Promise.all([
          readFile(bundlePath),
          readFile(imagePath),
        ]);
        const review = readExcerpts(json, bytes, digest);
        const text = [
          'Replayed Knolo query ' + review.receiptId + '.',
          'The policy returned ' + review.decision + '.',
          review.spans.length +
            ' recorded excerpt' +
            (review.spans.length === 1 ? '.' : 's.'),
          'Replay checks integrity. Review the source before relying on a claim.',
        ].join(' ');
        return {
          content: [{ type: 'text', text }],
          _meta: { 'io.knolo/review': review },
        };
      } catch {
        // Don't put filesystem paths or verifier details in the model's answer.
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: 'Cannot review this receipt. Check the citation, image and display limits locally.',
            },
          ],
        };
      }
    }
  );
  return server;
});
