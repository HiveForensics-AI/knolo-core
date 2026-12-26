import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
for (const name of ['manual', 'claim-import', 'json-import']) {
  const result = spawnSync(process.execPath, [path.join(here, name, 'run.mjs')], { encoding: 'utf8' });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.error) {
    console.error(`Failed to run ${name}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    if (result.stderr) process.stderr.write(result.stderr);
    else if (result.signal) console.error(`${name} terminated by signal ${result.signal}`);
    process.exit(result.status ?? 1);
  }
}
