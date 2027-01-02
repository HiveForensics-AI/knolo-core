// Build the Knowledge Image from knowledge/ with knolo-box and export it.
// Usage: node scripts/build.mjs [output-directory]   (default: pack/)
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bins, packDir, readJson, root, runNode, writeJson } from './lib.mjs';

export async function buildPack(out) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'mcp-diag-build-'));
  // Box also looks for skills, memory and transcripts under the home
  // directory. An empty home keeps the publisher's own files out.
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  for (const key of Object.keys(env)) {
    if (/^(KNOLO_|GROK_)/u.test(key)) delete env[key];
  }
  const config = path.join(home, 'box.config.json');
  const empty = path.join(home, 'empty');
  const exported = path.join(home, 'export');
  const box = async (...args) => {
    const result = await runNode(bins.box, args, { env });
    if (result.code !== 0) {
      throw new Error(`knolo-box ${args[0]} failed\n${result.stderr}`);
    }
  };
  try {
    mkdirSync(empty);
    await box(
      ...['init', '--config', config, '--files', path.join(root, 'knowledge')],
      ...['--skills', empty, '--managed-skills', empty, '--agent', 'publisher']
    );
    await box('build', '--config', config);
    await box(
      ...['export', '--config', config, '--scope', 'files'],
      ...['--license', 'Apache-2.0', '--out', exported]
    );
    const report = readJson(path.join(exported, 'export-report.json'));
    const [image] = report.images;
    mkdirSync(out, { recursive: true });
    copyFileSync(path.join(exported, 'files.v5'), path.join(out, 'files.v5'));
    copyFileSync(
      path.join(home, '.knolo/box/policy.json'),
      path.join(out, 'policy.json')
    );
    const pin = {
      sha256: image.sha256,
      stateRoot: image.stateRoot,
      bytes: image.bytes,
      chunks: image.chunks,
      license: report.license,
      // The secret and private-scope scan that knolo-box export ran.
      exportFindings: report.findings,
    };
    writeJson(path.join(out, 'pin.json'), pin);
    return pin;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const out = process.argv[2] ? path.resolve(process.argv[2]) : packDir;
  console.log(JSON.stringify(await buildPack(out), null, 2));
}
