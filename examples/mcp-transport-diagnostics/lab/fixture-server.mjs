// A small MCP stdio server with one injectable fault.
// Usage: node fixture-server.mjs <mode>
// It exists so the lab can reproduce a symptom on demand. Do not deploy it.
import {
  serveStdio,
  StdioServerTransport,
} from '@modelcontextprotocol/server/stdio';
import { createFixture } from './fixture-tools.mjs';

const mode = process.argv[2] ?? 'healthy';

switch (mode) {
  case 'healthy':
    serveStdio(createFixture);
    break;
  case 'stdout-line':
    // A complete non-JSON line before the protocol starts.
    console.log('fixture: starting up');
    serveStdio(createFixture);
    break;
  case 'stdout-fragment':
    // No trailing newline, so the text is glued to the first JSON-RPC reply.
    process.stdout.write('loading...');
    serveStdio(createFixture);
    break;
  case 'silent':
    // Alive, reads stdin, never answers.
    process.stdin.resume();
    break;
  case 'exit-early':
    console.error('fixture: missing required setting DATABASE_FILE');
    process.exit(1);
    break;
  case 'legacy-only':
    // Hand-wired transport: answers initialize, not server/discover.
    await createFixture().connect(new StdioServerTransport());
    break;
  case 'modern-only':
    serveStdio(createFixture, { legacy: 'reject' });
    break;
  case 'pretty-json': {
    // Valid JSON, invalid framing: one message spread over several lines.
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      for (const line of chunk.split('\n').filter(Boolean)) {
        const { id } = JSON.parse(line);
        if (id === undefined) continue;
        const reply = { jsonrpc: '2.0', id, result: { ok: true } };
        process.stdout.write(`${JSON.stringify(reply, null, 2)}\n`);
      }
    });
    break;
  }
  default:
    console.error(`fixture: unknown mode ${mode}`);
    process.exit(2);
}
