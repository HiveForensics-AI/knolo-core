import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.resolve(here, '../glama');
const server = path.resolve(here, '../../packages/mcp/bin/knolo-mcp.mjs');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

// Keep the host's launch command separate from Knolo's mount and audit policy.
export async function prepare(directory, options = {}) {
  const dir = path.resolve(directory);
  const auditDir = path.join(dir, 'audit');
  const config = path.join(dir, 'knolo-mcp.json');
  const host = await readJson(path.join(here, 'mcp.json'));
  if (options.imagePath && !options.pins)
    throw new Error('Provide pins for a custom image.');
  const pins =
    options.pins ?? (await readJson(path.join(fixture, 'pins.json')));
  if (!pins.sha256 || !pins.stateRoot)
    throw new Error('Both sha256 and stateRoot are required.');
  const mount = {
    id: options.imageId ?? 'glama-demo',
    path: path.resolve(options.imagePath ?? path.join(fixture, 'demo.v5')),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    policyPath: path.resolve(
      options.policyPath ?? path.join(fixture, 'policy.json')
    ),
    agents: ['spark-ace-harness'],
    principal: options.principal ?? 'mcp:reader',
  };
  const knolo = { agentId: mount.agents[0], auditDir, mounts: [mount] };
  const entry = host.mcpServers.knolo;
  entry.command = process.execPath;
  entry.args = [server, '--config', config];
  await Promise.all(
    [server, mount.path, mount.policyPath].map((file) => access(file))
  );
  await mkdir(dir, { mode: 0o700 });
  await mkdir(auditDir, { mode: 0o700 });
  for (const [file, obj] of [
    [config, knolo],
    [path.join(dir, 'mcp.json'), host],
  ]) {
    await writeFile(file, JSON.stringify(obj, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    });
  }
  return { entry, auditDir, mount };
}

if (import.meta.main) {
  if (process.argv.length !== 3) {
    throw new Error('Usage: node prepare.mjs <new-directory>');
  }
  await access(path.resolve(here, '../../packages/mcp/dist/cli.js'));
  await prepare(process.argv[2]);
  console.log('Wrote mcp.json and knolo-mcp.json in the new directory.');
}
