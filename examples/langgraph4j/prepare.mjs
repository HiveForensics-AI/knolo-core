import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildBox } from '@knolo/box';

// Only the test's synthetic source directory is indexed. No default home roots.
const home = path.resolve(process.argv[2]);
const output = path.join(home, 'box');
const pins = await buildBox({
  output,
  grokHome: path.join(home, 'empty-home'),
  agentId: 'box',
  agents: ['box'],
  scopes: {
    files: { roots: [path.join(home, 'source')] },
    skills: { roots: [] },
    memory: { roots: [] },
    transcripts: { roots: [] },
  },
});

// A second, valid mount has the same pin but no source tracking information.
const config = JSON.parse(
  await readFile(path.join(output, 'knolo-mcp.json'), 'utf8')
);
for (const mount of config.mounts) {
  delete mount.sourceRoots;
  delete mount.sourceDigest;
  delete mount.builtAt;
}
await writeFile(path.join(output, 'untracked.json'), JSON.stringify(config));
process.stdout.write(pins.scopes.files.stateRoot);
