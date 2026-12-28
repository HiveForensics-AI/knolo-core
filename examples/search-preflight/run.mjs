import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { preflight, PreflightError } from './preflight.mjs';

const [config, receipt, review, out] = process.argv.slice(2);
if (
  !review ||
  process.argv.length > 6 ||
  [config, receipt, review, out].some((s) => s?.startsWith('-'))
) {
  console.error(
    'Usage: node examples/search-preflight/run.mjs config.json receipt.json review.json [new-evidence-dir]'
  );
  process.exitCode = 2;
} else {
  const json = async (file) =>
    JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file))
    );
  try {
    const { report, evidence } = await preflight(
      await json(config),
      await readFile(receipt),
      await json(review)
    );
    if (out) {
      await mkdir(out, { mode: 0o700 });
      for (const [name, bytes] of Object.entries(evidence)) {
        await writeFile(join(out, name + '.json'), bytes, {
          mode: 0o600,
          flag: 'wx',
        });
      }
    }
    console.log(JSON.stringify(report, null, 2));
    if (!report.current.covered) process.exitCode = 1;
  } catch (error) {
    // Third-party errors may include query text or local paths.
    console.error(
      error instanceof PreflightError
        ? error.message
        : 'Cannot run preflight. Check local files, access, pins and output directory.'
    );
    process.exitCode = 2;
  }
}
