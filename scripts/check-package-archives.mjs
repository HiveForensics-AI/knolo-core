import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function requireFiles(name, files, expected) {
  const included = new Set(files.map((file) => file.replaceAll('\\', '/')));
  for (const file of expected) {
    if (!included.has(file)) {
      throw new Error(`${name}: archive is missing ${file}`);
    }
  }
}

// npm run supplies the JS entry point, including when launched via npm.cmd.
// Keep the CLI path and every argument separate, even in checkouts with spaces.
export function checkArchives(
  npmPackages,
  rustPackages,
  { npmCli = process.env.npm_execpath, run = execFileSync } = {}
) {
  if (!npmCli)
    throw new Error('Run npm run release:archives from the repository root.');
  const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] };
  const cache = join(tmpdir(), 'knolo-v5-npm-publication-check-cache');
  for (const { name, expected } of npmPackages) {
    const args = [
      npmCli,
      '--cache',
      cache,
      'pack',
      '--workspace',
      name,
      '--dry-run',
      '--json',
    ];
    const results = JSON.parse(run(process.execPath, args, options));
    if (results.length !== 1 || results[0].name !== name) {
      throw new Error(`Expected a single npm archive for ${name}`);
    }
    requireFiles(
      name,
      results[0].files.map((file) => file.path),
      expected
    );
    console.log(`npm archive check passed: ${name}`);
  }
  for (const { manifest, expected } of rustPackages) {
    const args = [
      'package',
      '--manifest-path',
      manifest,
      '--allow-dirty',
      '--no-verify',
      '--list',
    ];
    const files = run('cargo', args, options).split(/\r?\n/);
    requireFiles(manifest, files, expected);
    console.log(`Rust archive check passed: ${manifest}`);
  }
  console.log('Package archive checks passed.');
}
