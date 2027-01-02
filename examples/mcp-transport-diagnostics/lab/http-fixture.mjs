// A loopback-only Streamable HTTP endpoint built on the MCP TypeScript SDK.
import http from 'node:http';
import {
  createMcpHandler,
  hostHeaderValidationResponse,
  originValidationResponse,
} from '@modelcontextprotocol/server';
import { createFixture } from './fixture-tools.mjs';

const LOOPBACK = '127.0.0.1';

/** Serve MCP at /mcp on a free loopback port. */
export async function startHttpFixture(options = {}) {
  const handler = createMcpHandler(createFixture, options);
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
    });
    const response =
      new URL(request.url).pathname !== '/mcp'
        ? new Response('no such route', { status: 404 })
        : (hostHeaderValidationResponse(request, [LOOPBACK]) ??
          originValidationResponse(request, [LOOPBACK]) ??
          (await handler.fetch(request)));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise((resolve) => server.listen(0, LOOPBACK, resolve));
  const origin = `http://${LOOPBACK}:${server.address().port}`;
  return {
    origin,
    url: `${origin}/mcp`,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}
