import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../../packages/core/dist/index.js';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const knoloCliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

const openPolicy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'compose:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'compose:reader',
      kind: 'chunk',
    },
  ],
};

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function runKnoloCli(args) {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [knoloCliBin, ...args],
      { cwd: repoRoot }
    );
    return { ok: true, code: 0, stdout, stderr };
  } catch (error) {
    return {
      ok: false,
      code: typeof error.code === 'number' ? error.code : 1,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? error.message ?? '',
    };
  }
}

function buildPackImage(actor, files) {
  return createKnowledgeImageV5({
    actor,
    policy: openPolicy,
    objects: files.map(({ filePath, text }) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { path: filePath, license: 'Apache-2.0' },
    })),
  });
}

/**
 * End-to-end offline demo showing two independent Apache-2.0 upstream V5
 * packs cited by a third derived pack via `knolo compose` and `knolo attest`,
 * without changing either upstream pack's stateRoot.
 */
export async function runTwoPackComposeDemo() {
  const workDir = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-compose-two-packs-')
  );
  try {
    // 1. Build two small Apache-2.0 upstream packs independently.
    const slaImage = buildPackImage('eu-sla-baseline', [
      {
        filePath: 'sla/response-targets.md',
        text: 'Severity-1 production incidents require initial acknowledgement within 15 minutes and status updates every 30 minutes.',
      },
      {
        filePath: 'sla/uptime.md',
        text: 'Core API availability commitment is 99.95 percent measured monthly excluding scheduled maintenance windows.',
      },
    ]);

    const securityImage = buildPackImage('security-incident-policy', [
      {
        filePath: 'security/key-rotation.md',
        text: 'Compromised signing credentials must be revoked immediately and rotated across all hosts within 4 hours.',
      },
      {
        filePath: 'security/postmortem.md',
        text: 'Post-incident reviews with immutable evidence digests must be published internally within 72 hours.',
      },
    ]);

    // 2. Build a derived pack that synthesizes operational guidance citing both upstream packs.
    const derivedImage = buildPackImage('regional-ops-playbook', [
      {
        filePath: 'playbook/sev1-checklist.md',
        text: 'Regional Sev-1 playbook combining SLA acknowledgement windows (15m) with mandatory 4-hour key rotation and 72-hour postmortem digests.',
      },
    ]);

    const slaPath = path.join(workDir, 'sla-baseline.v5');
    const securityPath = path.join(workDir, 'security-policy.v5');
    const derivedPath = path.join(workDir, 'regional-ops-playbook.v5');
    const membersPath = path.join(workDir, 'members.json');
    const compositionDir = path.join(workDir, 'composition');
    const attestationPath = path.join(compositionDir, 'attestation.json');

    await writeFile(slaPath, slaImage.bytes);
    await writeFile(securityPath, securityImage.bytes);
    await writeFile(derivedPath, derivedImage.bytes);

    const beforeRoots = {
      sla: slaImage.stateRoot,
      security: securityImage.stateRoot,
      derived: derivedImage.stateRoot,
    };

    // 3. Cite BOTH upstream images in a composition-members-1 manifest.
    const membersManifest = {
      format: 'composition-members-1',
      version: 1,
      members: [
        {
          alias: 'sla-baseline',
          kind: 'v5-image',
          path: slaPath,
        },
        {
          alias: 'security-policy',
          kind: 'v5-image',
          path: securityPath,
        },
      ],
    };
    await writeFile(membersPath, JSON.stringify(membersManifest, null, 2));

    // 4. Run `knolo compose create` and `knolo compose verify`.
    const composeCreate = await runKnoloCli([
      'compose',
      'create',
      '--members',
      membersPath,
      '--host',
      derivedPath,
      '--out',
      compositionDir,
    ]);
    if (!composeCreate.ok) {
      throw new Error(`knolo compose create failed: ${composeCreate.stderr}`);
    }

    const composeVerify = await runKnoloCli([
      'compose',
      'verify',
      compositionDir,
    ]);
    if (!composeVerify.ok) {
      throw new Error(`knolo compose verify failed: ${composeVerify.stderr}`);
    }

    // 5. Run `knolo attest create` (`statement: cited`) and `knolo attest verify`.
    const attestCreate = await runKnoloCli([
      'attest',
      'create',
      '--composition',
      compositionDir,
      '--subject',
      'composition',
      '--statement',
      'cited',
      '--out',
      attestationPath,
    ]);
    if (!attestCreate.ok) {
      throw new Error(`knolo attest create failed: ${attestCreate.stderr}`);
    }

    const attestVerify = await runKnoloCli([
      'attest',
      'verify',
      attestationPath,
      '--composition',
      compositionDir,
    ]);
    if (!attestVerify.ok) {
      throw new Error(`knolo attest verify failed: ${attestVerify.stderr}`);
    }

    // 6. Confirm both upstream packs and the derived pack kept their exact stateRoots & bytes.
    const slaAfter = mountKnowledgeImageV5(
      new Uint8Array(await readFile(slaPath))
    );
    const securityAfter = mountKnowledgeImageV5(
      new Uint8Array(await readFile(securityPath))
    );
    const derivedAfter = mountKnowledgeImageV5(
      new Uint8Array(await readFile(derivedPath))
    );

    const compositionJson = JSON.parse(
      await readFile(path.join(compositionDir, 'composition.json'), 'utf8')
    );
    const attestationJson = JSON.parse(await readFile(attestationPath, 'utf8'));

    // 7. Fail-closed proof: flip 1 byte in a copied member inside composition/members/
    //    and confirm `knolo compose verify` rejects it with COMPOSITION_DIGEST_MISMATCH
    //    while the original upstream files remain untouched.
    const copiedMemberPath = path.join(
      compositionDir,
      'members',
      'security-policy.knolo'
    );
    const mutated = new Uint8Array(await readFile(copiedMemberPath));
    mutated[mutated.length - 1] ^= 1;
    await writeFile(copiedMemberPath, mutated);

    const tamperedVerify = await runKnoloCli([
      'compose',
      'verify',
      compositionDir,
    ]);

    return {
      upstreamByteSha256: {
        sla: sha256Hex(slaImage.bytes),
        security: sha256Hex(securityImage.bytes),
        derived: sha256Hex(derivedImage.bytes),
      },
      beforeRoots,
      afterRoots: {
        sla: slaAfter.stateRoot,
        security: securityAfter.stateRoot,
        derived: derivedAfter.stateRoot,
      },
      stateRootsUnchanged:
        beforeRoots.sla === slaAfter.stateRoot &&
        beforeRoots.security === securityAfter.stateRoot &&
        beforeRoots.derived === derivedAfter.stateRoot,
      memberAliases: compositionJson.members.map((m) => m.alias),
      compositionRoot: compositionJson.compositionRoot,
      composeVerifyStdout: composeVerify.stdout.trim(),
      attestStatement: attestationJson.statement,
      attestVerifyStdout: attestVerify.stdout.trim(),
      tamperedRejected: !tamperedVerify.ok,
      tamperedOutput:
        `${tamperedVerify.stdout}\n${tamperedVerify.stderr}`.trim(),
    };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const result = await runTwoPackComposeDemo();
  console.log(JSON.stringify(result, null, 2));
}
