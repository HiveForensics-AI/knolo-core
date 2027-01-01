import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';

import type { Digest } from '@knolo/core';

import { RUNLOG_FILE, type RunLogEntryV1 } from './types.js';

export type RunEntryProofV1 = {
  version: 'knolo-runlog-inclusion-v1';
  runId: string;
  seq: number;
  entryDigest: Digest;
  siblings: Digest[];
  merkleRoot: Digest;
};

export async function proveRunEntry(
  log: string,
  seq: number
): Promise<RunEntryProofV1> {
  const entries = await readEntries(log);
  if (!Number.isSafeInteger(seq) || seq < 0 || seq >= entries.length) {
    throw new Error('Run log inclusion sequence is invalid.');
  }
  const leaves = entries.map((entry) => leafHash(entry.entryDigest));
  const tree = buildTree(leaves);
  return {
    version: 'knolo-runlog-inclusion-v1',
    runId: entries[0].runId,
    seq,
    entryDigest: entries[seq].entryDigest,
    siblings: inclusionPath(tree, seq),
    merkleRoot: tree[tree.length - 1][0],
  };
}

export function verifyRunEntry(
  proof: RunEntryProofV1,
  expectedMerkleRoot: Digest
): boolean {
  if (
    !proof ||
    proof.version !== 'knolo-runlog-inclusion-v1' ||
    proof.merkleRoot !== expectedMerkleRoot
  ) {
    return false;
  }
  let hash = leafHash(proof.entryDigest);
  let index = proof.seq;
  for (const sibling of proof.siblings) {
    hash = index % 2 === 0 ? nodeHash(hash, sibling) : nodeHash(sibling, hash);
    index = Math.floor(index / 2);
  }
  return hash === expectedMerkleRoot;
}

export async function runMerkleRoot(log: string): Promise<Digest> {
  const entries = await readEntries(log);
  const tree = buildTree(entries.map((entry) => leafHash(entry.entryDigest)));
  return tree[tree.length - 1][0];
}

function leafHash(digest: string): Digest {
  return prefixed(
    createHash('sha256')
      .update(Buffer.concat([Buffer.from([0x00]), digestBytes(digest)]))
      .digest()
  );
}

function nodeHash(left: Digest, right: Digest): Digest {
  return prefixed(
    createHash('sha256')
      .update(
        Buffer.concat([
          Buffer.from([0x01]),
          digestBytes(left),
          digestBytes(right),
        ])
      )
      .digest()
  );
}

function buildTree(leaves: Digest[]): Digest[][] {
  if (leaves.length === 0) throw new Error('Run log is empty.');
  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const current = levels[levels.length - 1];
    const next: Digest[] = [];
    for (let index = 0; index < current.length; index += 2) {
      const left = current[index];
      const right = current[index + 1] ?? left;
      next.push(nodeHash(left, right));
    }
    levels.push(next);
  }
  return levels;
}

function inclusionPath(tree: Digest[][], seq: number): Digest[] {
  const siblings: Digest[] = [];
  let index = seq;
  for (let level = 0; level < tree.length - 1; level += 1) {
    const nodes = tree[level];
    const siblingIndex = index % 2 === 0 ? index + 1 : index - 1;
    siblings.push(nodes[siblingIndex] ?? nodes[index]);
    index = Math.floor(index / 2);
  }
  return siblings;
}

async function readEntries(log: string): Promise<RunLogEntryV1[]> {
  const resolved = path.resolve(log);
  const file =
    path.basename(resolved) === RUNLOG_FILE
      ? resolved
      : path.join(resolved, RUNLOG_FILE);
  return (await readFile(file, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RunLogEntryV1);
}

function digestBytes(digest: string): Buffer {
  return Buffer.from(digest.replace(/^sha256-/, ''), 'hex');
}

function prefixed(bytes: Buffer): Digest {
  return `sha256-${bytes.toString('hex')}`;
}
