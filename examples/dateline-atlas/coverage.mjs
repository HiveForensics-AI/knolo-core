import assert from 'node:assert/strict';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
  evidenceSpanTextV1,
  verifyEvidenceGateV1,
} from '@knolo/evidence-gate';

export function covers([west, south, east, north], [lon, lat]) {
  if (lat < south || lat > north) return false;
  const inside = (x) =>
    west <= east ? x >= west && x <= east : x >= west || x <= east;
  return inside(lon) || (Math.abs(lon) === 180 && inside(-lon));
}

// Work only with the bytes returned by the search. A verified top hit
// alone is insufficient to identify a conflict across the three notices.
export function readNotices(image, hits) {
  const notices = hits.map((hit) => {
    const object = image.objects.find((item) => item.id === hit.objectId);
    assert.ok(object);
    const rows = [...hit.excerpt.matchAll(/^\{"type":"TileNotice",.*\}$/gm)];
    assert.equal(rows.length, 1, 'Expected one complete notice per excerpt');
    const [match] = rows;
    // JavaScript string indexes count UTF-16 units. The gate takes UTF-8 bytes.
    const start =
      hit.start + Buffer.byteLength(hit.excerpt.slice(0, match.index));
    const end = start + Buffer.byteLength(match[0]);
    assert.ok(end <= hit.end);
    assert.equal(evidenceSpanTextV1(object, start, end), match[0]);
    const row = JSON.parse(match[0]);
    assert.equal(typeof row.available, 'boolean');
    return {
      ...row,
      span: {
        objectId: object.id,
        sourceDigest: evidenceSourceDigestV1(image, object.id),
        start,
        end,
      },
    };
  });
  assert.deepEqual(
    notices.map((n) => n.id).sort(),
    ['hold', 'inlet', 'mosaic'],
    'Need all three distinct notices for this edition'
  );
  return notices;
}

export function assess(image, knowledge, notices, point) {
  const evidence = notices
    .filter((n) => covers(n.bbox, point))
    .map((n) => ({
      ...n.span,
      relation: n.available ? 'supports' : 'contradicts',
    }));
  const request = {
    image,
    principal: 'box:reader',
    policy: {
      knowledge,
      requireEvidenceFor: ['fact'],
      onConflict: 'contested',
    },
    claims: [
      {
        id: 'coverage',
        text: `Offline tiles are available at [${point.join(', ')}].`,
        modality: 'fact',
        evidence,
      },
    ],
  };
  const result = evaluateEvidenceGateV1(request);
  verifyEvidenceGateV1(result, request);
  return result.claims[0].decision;
}
