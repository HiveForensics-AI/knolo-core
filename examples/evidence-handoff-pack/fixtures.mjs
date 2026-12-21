import { readFile, readdir } from 'node:fs/promises';
import { assessHandoff, sha256 } from './assess.mjs';

export async function loadFixture() {
  const root = new URL('./cases/', import.meta.url);
  const files = new Map();
  for (const entry of await readdir(new URL('files/', root), {
    withFileTypes: true,
  })) {
    if (!entry.isFile())
      throw new Error('Fixture inventory must contain regular files only.');
    files.set(entry.name, await readFile(new URL(`files/${entry.name}`, root)));
  }
  return {
    manifestBytes: await readFile(new URL('manifest.json', root)),
    expectedManifestSha256: JSON.parse(
      await readFile(new URL('manifest-pin.json', root), 'utf8')
    ).sha256,
    custody: JSON.parse(await readFile(new URL('custody.json', root), 'utf8')),
    receiver: 'demo-reviewer',
    files,
  };
}

export function cloneFixture(input) {
  return {
    ...input,
    manifestBytes: Uint8Array.from(input.manifestBytes),
    custody: structuredClone(input.custody),
    files: new Map(
      [...input.files].map(([name, bytes]) => [name, Uint8Array.from(bytes)])
    ),
  };
}

export const scenarios = [
  {
    name: 'complete-transfer',
    status: 'READY_FOR_REVIEW',
    codes: [],
    change() {},
  },
  {
    name: 'same-length-byte-change',
    status: 'HOLD',
    codes: ['DIGEST_MISMATCH'],
    change(f) {
      f.files.get('service-log.txt')[0] ^= 1;
    },
  },
  {
    name: 'missing-file',
    status: 'HOLD',
    codes: ['MISSING_FILE'],
    change(f) {
      f.files.delete('collection-note.txt');
    },
  },
  {
    name: 'unexpected-file',
    status: 'HOLD',
    codes: ['UNEXPECTED_FILE'],
    change(f) {
      f.files.set(
        'extra.txt',
        new TextEncoder().encode('Unlisted synthetic attachment.')
      );
    },
  },
  {
    name: 'replaced-file-and-manifest',
    status: 'HOLD',
    codes: ['MANIFEST_PIN_MISMATCH'],
    change(f) {
      const bytes = f.files.get('service-log.txt');
      bytes[0] ^= 1;
      const manifest = JSON.parse(new TextDecoder().decode(f.manifestBytes));
      manifest.items.find((item) => item.path === 'service-log.txt').sha256 =
        sha256(bytes);
      f.manifestBytes = new TextEncoder().encode(
        `${JSON.stringify(manifest, null, 2)}\n`
      );
      // The independently supplied expected pin stays unchanged.
    },
  },
  {
    name: 'custody-gap-with-intact-bytes',
    status: 'HOLD',
    codes: ['CUSTODY_GAP'],
    change(f) {
      f.custody.events[2].from = 'unrecorded-holder';
    },
  },
  {
    name: 'missing-final-transfer',
    status: 'HOLD',
    codes: ['INCOMPLETE_HANDOFF'],
    change(f) {
      f.custody.events.pop();
    },
  },
  {
    name: 'out-of-order-custody',
    status: 'HOLD',
    codes: ['CUSTODY_TIME_ORDER'],
    change(f) {
      f.custody.events[2].at = '2026-12-01T08:00:00.000Z';
    },
  },
  {
    name: 'wrong-received-digest',
    status: 'HOLD',
    codes: ['CUSTODY_DIGEST_MISMATCH'],
    change(f) {
      f.custody.events[0].receivedSha256 = '0'.repeat(64);
    },
  },
];

export function assessScenarios(fixture) {
  return scenarios.map(({ name, change }) => {
    const input = cloneFixture(fixture);
    change(input);
    return { name, ...assessHandoff(input) };
  });
}
