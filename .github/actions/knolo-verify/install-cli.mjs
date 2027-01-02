/**
 * Install an exact @knolo/cli version for the composite action.
 * Ranges, tags, and shell metacharacters are rejected before npm runs.
 */
import { spawnSync } from 'node:child_process';

const version = process.env.KNOLO_CLI_VERSION ?? '';
if (
  version.length > 64 ||
  !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)
) {
  console.error(
    'cli-version must be an exact version such as 6.2.0. Ranges and latest are rejected.'
  );
  process.exit(1);
}

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(
  npmBin,
  ['install', '--global', `@knolo/cli@${version}`, '--ignore-scripts'],
  { stdio: 'inherit' }
);
if (result.error) {
  console.error(`Failed to invoke ${npmBin}: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
