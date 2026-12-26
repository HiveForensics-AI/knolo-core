// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';

// Pinned separately from the bundle. A different valid query can cite survey
// mileage from this very same pack, which must not authorize a dispatch.
export const pin = {
  sha256: 'f376a1ce71b77854736eacccda1ba681bdb0066cd6f9f0612d6c570b09fccfc8',
  stateRoot: 'sha256-a0e107a1cb5006e7b497a487d693d64b086c5fcf65944cb5be081a375ec68ffb',
};

export function readDispatch(image, bundle) {
  const receipt = verifyKnoloReceiptBundleV1(bundle, image);
  assert.equal(receipt.ok, true);
  assert.equal(receipt.byteSha256, pin.sha256);
  assert.equal(receipt.stateRoot, pin.stateRoot);
  assert.equal(receipt.type, 'openclaw-knolo-query-v1');
  assert.equal(receipt.principal, 'box:reader');
  assert.equal(receipt.decision, 'allow');
  const { query, returned, authorization } = bundle.receipt;
  assert.equal(query, 'seabird', 'expected the dispatch query');
  assert.equal(returned.length, 1, 'expected one manifest');
  const [{ objectId, start, end }] = returned;
  assert.deepEqual(authorization.allowedHits.map((hit) => hit.objectId), [objectId]);

  const object = mountKnowledgeImageV5(image).objects.find((o) => o.id === objectId);
  assert.ok(object, 'the cited object must exist');
  assert.ok(start === 0 && end === object.bytes.length, 'need the full manifest');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(object.bytes);
  const blocks = [...text.matchAll(/^```json\n([\s\S]*?)\n```$/gm)];
  assert.equal(blocks.length, 1);
  const sheet = JSON.parse(blocks[0][1]);
  assert.equal(sheet.cost, 'nearest-integer-per-leg');
  return { sheet, evidence: { receiptId: receipt.receiptId, objectId, start, end } };
}

function leg([x, y], [u, v]) {
  return Math.round(Math.hypot(x - u, y - v));
}

export function inspectPlan({ stops, vehicles, capacity, depot }, routes) {
  assert.ok(Array.isArray(routes) && routes.length <= vehicles, 'fleet size');
  const seen = new Set();
  const loads = [];
  const legs = [];
  for (const route of routes) {
    assert.ok(Array.isArray(route) && route.length, 'empty route');
    let load = 0;
    let previous = depot;
    const costs = [];
    for (const id of route) {
      assert.ok(Number.isInteger(id) && id > 0 && id <= stops.length, 'invalid stop');
      assert.ok(!seen.has(id), 'duplicate stop ' + id);
      seen.add(id);
      const next = stops[id - 1];
      load += next[2];
      costs.push(leg(previous, next));
      previous = next;
    }
    costs.push(leg(previous, depot));
    loads.push(load);
    legs.push(costs);
  }
  assert.equal(seen.size, stops.length, 'missing stop');
  const over = loads.findIndex((load) => load > capacity);
  const cost = legs.flat().reduce((sum, value) => sum + value, 0);
  return { loads, legs, cost, overloadedVan: over === -1 ? null : over + 1 };
}

// A small-instance reference. Find the least closed-tour cost for every
// capacity-feasible subset. Then cover every stop exactly once with those tours.
export function minimumCost({ depot, stops, vehicles, capacity }) {
  const n = stops.length;
  assert.ok(n > 0 && n <= 10, 'exact reference supports 1 to 10 stops');
  const size = 1 << n;
  const endAt = Array.from({ length: size }, () => Array(n).fill(Infinity));
  const tour = Array(size).fill(Infinity);
  for (let mask = 1; mask < size; mask++) {
    const load = stops.reduce((sum, s, i) => sum + ((mask & (1 << i)) ? s[2] : 0), 0);
    if (load > capacity) continue;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const rest = mask ^ (1 << i);
      const home = leg(depot, stops[i]);
      let best = rest ? Infinity : home;
      for (let j = 0; j < n; j++) {
        if (rest & (1 << j)) {
          best = Math.min(best, endAt[rest][j] + leg(stops[j], stops[i]));
        }
      }
      endAt[mask][i] = best;
      tour[mask] = Math.min(tour[mask], best + home);
    }
  }

  let costs = Array(size).fill(Infinity);
  costs[0] = 0;
  for (let van = 0; van < vehicles; van++) {
    const next = costs.slice(); // It is legal to leave a van at the depot.
    for (let mask = 1; mask < size; mask++) {
      const first = mask & -mask;
      for (let sub = mask; sub; sub = (sub - 1) & mask) {
        if (sub & first) {
          next[mask] = Math.min(next[mask], tour[sub] + costs[mask ^ sub]);
        }
      }
    }
    costs = next;
  }
  return costs[size - 1];
}

export function audit(image, bundle, routes) {
  const { sheet, evidence } = readDispatch(image, bundle);
  const plan = inspectPlan(sheet, routes);
  if (plan.overloadedVan !== null) {
    return { verdict: 'overload', capacity: sheet.capacity, ...plan, evidence };
  }
  const optimum = minimumCost(sheet);
  const gap = plan.cost - optimum;
  return { verdict: gap === 0 ? 'optimal' : 'longer', optimum, gap, ...plan, evidence };
}
