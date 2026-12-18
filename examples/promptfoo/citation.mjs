import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';

const fixture = new URL(
  '../windows-node-ci-pack/verification/',
  import.meta.url
);
const pin =
  'sha256-73206a322884277fd4cb74470ff1014d965c1f78f2165e14f7823710065569b7';

function result(pass, reason) {
  return { pass, score: pass ? 1 : 0, reason };
}

// Replay once per loaded module. A broken fixture is an evaluation setup
// error, so even a negative test cannot pass by inverting a verifier failure.
export function makeGrader(raw, image, expected) {
  if ('sha256-' + createHash('sha256').update(raw).digest('hex') !== expected) {
    throw new Error('Unexpected Knolo bundle digest');
  }
  const bundle = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(raw)
  );
  const report = verifyKnoloReceiptBundleV1(bundle, image);
  if (
    !report.ok ||
    !report.redactedCaller ||
    report.type !== 'openclaw-knolo-query-v1' ||
    report.decision !== 'allow' ||
    report.integrity !== 'record-and-replay'
  ) {
    throw new Error('Expected a redacted, replayable, allowed Knolo query');
  }

  const { objects } = mountKnowledgeImageV5(image);
  const evidence = bundle.receipt.returned.map(({ objectId, start, end }) => {
    const obj = objects.find((o) => o.id === objectId);
    if (
      obj?.kind !== 'chunk' ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      end > obj.bytes.length ||
      start >= end
    )
      throw new Error('Expected a nonempty chunk span');
    // Keep only a private copy of the returned window, in original byte coordinates.
    return {
      start,
      end,
      bytes: Uint8Array.from(obj.bytes.subarray(start, end)),
    };
  });

  return (output, context) => {
    const target = context?.config?.span;
    if (
      !Number.isSafeInteger(target) ||
      target < 1 ||
      target > evidence.length
    ) {
      throw new Error('Set config.span to a one-based returned span number');
    }
    let answer = output;
    if (typeof answer === 'string') {
      try {
        answer = JSON.parse(answer);
      } catch {
        return result(false, 'Expected a JSON citation');
      }
    }
    const { span, start, end, quote } = answer ?? {};
    if (span !== target) return result(false, 'Wrong returned span');
    const window = evidence[target - 1];
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < window.start ||
      end > window.end ||
      start >= end
    ) {
      return result(false, 'Range outside returned evidence or empty');
    }
    if (typeof quote !== 'string' || !quote.trim())
      return result(false, 'Empty quote');
    const selected = window.bytes.subarray(
      start - window.start,
      end - window.start
    );
    return compareQuote(selected, quote);
  };
}

// Decode strictly so a cut through a code point cannot match a replacement
// character. A BOM inside a selection is literal evidence.
export function compareQuote(selected, quote) {
  let actual;
  try {
    actual = new TextDecoder('utf-8', {
      fatal: true,
      ignoreBOM: true,
    }).decode(selected);
  } catch {
    return result(false, 'Invalid UTF-8 byte boundaries');
  }
  if (quote !== actual)
    return result(false, 'Quote differs at the supplied offsets');
  return result(true, 'Exact quote in the requested Knolo span');
}

export default makeGrader(
  readFileSync(new URL('search.receipt.json', fixture)),
  readFileSync(new URL('skills.v5', fixture)),
  pin
);
