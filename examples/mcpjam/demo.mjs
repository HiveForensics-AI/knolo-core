import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildBox, defaultBoxConfig, mcpBinPath } from '@knolo/box';

process.env.MCPJAM_TELEMETRY_DISABLED = '1';
const { MCPClientManager } = await import('@mcpjam/sdk');
const { call, lookup } = await import('./freshness.mjs');

export async function withHandbook(run, { tracked = true } = {}) {
  const manager = new MCPClientManager();
  const home = await mkdtemp(path.join(tmpdir(), 'knolo handbook '));
  const source = path.join(home, 'public');
  const box = defaultBoxConfig({}, home);
  // Explicit empty roots keep the example independent of the user's data.
  box.scopes = {
    files: { roots: [source] },
    skills: { roots: [] },
    memory: { roots: [] },
    transcripts: { roots: [] },
  };
  const edit = (room) =>
    writeFile(
      path.join(source, 'badges.md'),
      `Badge collection is in ${room}.\n`
    );
  const rebuild = () => buildBox(box);
  try {
    await mkdir(source);
    await mkdir(box.grokHome);
    await edit('Hall A');
    await rebuild();
    const configPath = path.join(box.output, 'knolo-mcp.json');
    if (!tracked) {
      const config = JSON.parse(await readFile(configPath, 'utf8'));
      delete config.mounts[0].sourceRoots;
      await writeFile(configPath, JSON.stringify(config));
    }
    await manager.connectToServer('event', {
      command: process.execPath,
      args: [mcpBinPath(), '--config', configPath],
    });
    try {
      const { tools } = await manager.listTools('event');
      for (const name of [
        'knolo_status',
        'knolo_verify',
        'knolo_search',
        'knolo_get',
      ]) {
        if (!tools.some((tool) => tool.name === name))
          throw new Error(`Missing ${name}`);
      }
      return await run({ manager, edit, rebuild });
    } finally {
      await manager.disconnectServer('event');
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

export function demo() {
  return withHandbook(async ({ manager, edit, rebuild }) => {
    const rows = [];
    async function observe(stage) {
      const query = 'badge collection';
      // Only this synthetic demonstration shows the unguarded search result.
      const {
        results: [pin],
      } = await call(manager, 'event', 'knolo_verify', { imageId: 'files' });
      const {
        hits: [raw],
      } = await call(manager, 'event', 'knolo_search', {
        query,
        imageIds: ['files'],
        limit: 1,
      });
      const answer = await lookup(manager, 'event', 'files', query);
      rows.push({
        stage,
        valid: pin.valid,
        stale: pin.stale,
        root: pin.stateRoot,
        indexed: raw.excerpt.split('\n').at(-1),
        decision: answer.decision,
        shown: answer.content?.split('\n').at(-1) ?? null,
      });
    }
    await observe('Built');
    await edit('Room B12');
    await observe('Source edited');
    await rebuild();
    await observe('Rebuilt');
    return rows;
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const rows = await demo();
  console.table(rows.map(({ root, ...fields }) => fields));
}
