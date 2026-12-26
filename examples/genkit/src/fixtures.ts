import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface MountedPackFixture {
  id: string;
  imagePath: string;
  policyPath: string;
  sha256: string;
  stateRoot: string;
}

export interface MultiPackFixtureWorkspace {
  rootDir: string;
  auditDir: string;
  configPath: string;
  packs: {
    refundPolicy: MountedPackFixture;
    securityRunbook: MountedPackFixture;
    restrictedHr: MountedPackFixture;
    queryOnlyPolicy: MountedPackFixture;
  };
}

interface CoreModule {
  createKnowledgeImageV5: (input: {
    policy: Record<string, unknown>;
    objects: Array<{
      kind: 'chunk';
      bytes: Uint8Array;
      meta: Record<string, string>;
    }>;
  }) => { bytes: Uint8Array; stateRoot: string };
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

async function loadCore(): Promise<CoreModule> {
  const localCore = path.join(repoRoot, 'packages/core/dist/index.js');
  if (!existsSync(localCore)) {
    throw new Error(
      `Missing built @knolo/core at ${localCore}. Run "npm run build --workspace @knolo/core" from the repository root.`
    );
  }
  return (await import(pathToFileURL(localCore).href)) as CoreModule;
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function createMultiPackFixtureWorkspace(
  prefix = 'knolo-genkit-'
): Promise<MultiPackFixtureWorkspace> {
  const core = await loadCore();
  const encoder = new TextEncoder();
  const rootDir = await mkdtemp(path.join(os.tmpdir(), prefix));
  const auditDir = path.join(rootDir, 'audit');
  await mkdir(auditDir, { recursive: true });

  const allowQueryAndRead = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };

  const denyAllPolicy = {
    version: 1,
    default: 'deny',
    rules: [],
  };

  const queryOnlyPolicyObj = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };

  async function buildPack(
    id: string,
    fileStem: string,
    policy: Record<string, unknown>,
    chunks: Array<{ text: string; namespace: string }>
  ): Promise<MountedPackFixture> {
    const built = core.createKnowledgeImageV5({
      policy,
      objects: chunks.map((chunk) => ({
        kind: 'chunk' as const,
        bytes: encoder.encode(chunk.text),
        meta: { namespace: chunk.namespace },
      })),
    });
    const imagePath = path.join(rootDir, `${fileStem}.v5`);
    const policyPath = path.join(rootDir, `${fileStem}.policy.json`);
    await writeFile(imagePath, built.bytes);
    await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
    return {
      id,
      imagePath,
      policyPath,
      sha256: sha256Hex(built.bytes),
      stateRoot: built.stateRoot,
    };
  }

  const refundPolicy = await buildPack(
    'refund-policy',
    'refund-policy',
    allowQueryAndRead,
    [
      {
        text: 'Annual enterprise refunds are available within 30 days of invoice issue.',
        namespace: 'billing',
      },
      {
        text: 'Monthly plans qualify for prorated cancellation within 14 days.',
        namespace: 'billing',
      },
    ]
  );

  const securityRunbook = await buildPack(
    'security-runbook',
    'security-runbook',
    allowQueryAndRead,
    [
      {
        text: 'Hardware security keys rotate every 90 days under incident policy.',
        namespace: 'security',
      },
      {
        text: 'Production signing keys require two-person approval before revocation.',
        namespace: 'security',
      },
    ]
  );

  const restrictedHr = await buildPack(
    'restricted-hr',
    'restricted-hr',
    denyAllPolicy,
    [
      {
        text: 'Executive compensation bands are restricted to payroll administrators.',
        namespace: 'hr',
      },
    ]
  );

  const queryOnlyPolicy = await buildPack(
    'query-only-policy',
    'query-only-policy',
    queryOnlyPolicyObj,
    [
      {
        text: 'Audit escalation tickets must be acknowledged within 4 hours.',
        namespace: 'ops',
      },
    ]
  );

  const configPath = path.join(rootDir, 'knolo-mcp.json');
  const config = {
    agentId: 'genkit-host',
    auditDir,
    mounts: [refundPolicy, securityRunbook, restrictedHr, queryOnlyPolicy].map(
      (pack) => ({
        id: pack.id,
        path: pack.imagePath,
        sha256: pack.sha256,
        stateRoot: pack.stateRoot,
        policyPath: pack.policyPath,
        agents: ['genkit-host'],
        principal: 'mcp:reader',
      })
    ),
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  return {
    rootDir,
    auditDir,
    configPath,
    packs: {
      refundPolicy,
      securityRunbook,
      restrictedHr,
      queryOnlyPolicy,
    },
  };
}
