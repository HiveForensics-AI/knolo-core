// Offline test for examples/langgraph: no network, no model, no @langchain/*
// install. The graph searches the pinned image.v5 and records the receipt id.
// Usage: node --test examples/langgraph/graph.test.mjs
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
} from '@knolo/core';
import { buildKnoloLangGraph, loadPinnedImage } from './graph.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const imagePath = path.join(here, 'image.v5');
const pins = JSON.parse(await readFile(path.join(here, 'pins.json'), 'utf8'));

test('image.v5 matches its committed pin', async () => {
  assert.match(pins.sha256, /^[0-9a-f]{64}$/);
  assert.match(pins.stateRoot, /^sha256-[0-9a-f]{64}$/);

  const pinned = await loadPinnedImage({ imagePath, pins });
  assert.equal(pinned.sha256, pins.sha256);
  assert.equal(pinned.stateRoot, pins.stateRoot);
});

test('the verified retriever node records a replayable receipt id', async () => {
  const graph = buildKnoloLangGraph({ imagePath, pins, topK: 2 });
  const state = await graph.invoke({ query: 'annual enterprise refunds' });

  assert.equal(state.decision, 'answer');
  assert.equal(state.verified, true);
  assert.match(state.receiptId, /^sha256-[0-9a-f]{64}$/);
  assert.equal(state.receipt.stateRoot, pins.stateRoot);
  assert.equal(state.receipt.resultRoot, state.receiptId);
  assert.deepEqual(state.pin, {
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
  });
  assert.match(state.answer, /Annual enterprise refunds/);
  assert.ok(state.citations.length > 0);
  assert.equal(state.citations[0].text, state.answer);

  // The receipt id is the V5 query result root of the same plan, and the same
  // query against the same pin replays to the same id.
  const replay = queryKnowledgeImageV5(
    mountKnowledgeImageV5(await readFile(imagePath)),
    'FROM * SEARCH "annual enterprise refunds" LIMIT 2'
  );
  assert.equal(replay.resultRoot, state.receiptId);
  assert.equal(replay.planRoot, state.receipt.planRoot);

  const second = await graph.invoke({ query: 'annual enterprise refunds' });
  assert.equal(second.receiptId, state.receiptId);
});

test('a query with no grounded evidence abstains instead of recording a receipt', async () => {
  const graph = buildKnoloLangGraph({ imagePath, pins, topK: 2 });
  const state = await graph.invoke({ query: 'submarine propulsion warranty' });

  assert.equal(state.decision, 'abstain');
  assert.equal(state.receiptId, null);
  assert.equal(state.verified, false);
  assert.deepEqual(state.citations, []);
});

test('an unpinned image fails closed before any retrieval', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-langgraph-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const original = await readFile(imagePath);
  const tampered = Buffer.from(original);
  tampered[tampered.length - 1] ^= 0x01;
  const tamperedPath = path.join(dir, 'tampered.v5');
  await writeFile(tamperedPath, tampered);

  const graph = buildKnoloLangGraph({
    imagePath: tamperedPath,
    pins,
    topK: 2,
  });
  await assert.rejects(
    graph.invoke({ query: 'annual enterprise refunds' }),
    /Pinned image sha256 mismatch/
  );

  await assert.rejects(
    buildKnoloLangGraph({
      imagePath,
      pins: { ...pins, stateRoot: `sha256-${'0'.repeat(64)}` },
      topK: 2,
    }).invoke({ query: 'annual enterprise refunds' }),
    /Pinned image state root mismatch/
  );
});
