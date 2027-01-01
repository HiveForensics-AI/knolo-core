import { ax } from '@ax-llm/ax';

// This example uses newline-terminated records, one fact per line. Ignore
// headings and a possible clipped tail. Knolo addresses bytes, not JS indices.
function lines(hit) {
  const result = [];
  const bytes = Buffer.from(hit.excerpt);
  if (hit.start !== 0 || bytes.length !== hit.end) return result;
  let start = 0;
  while (start < bytes.length) {
    const lf = bytes.indexOf(10, start);
    if (lf < 0) break;
    const end = lf > start && bytes[lf - 1] === 13 ? lf - 1 : lf;
    const quote = bytes.toString('utf8', start, end);
    if (quote.trim() && !quote.trimStart().startsWith('#')) {
      result.push({ quote, start, end });
    }
    start = lf + 1;
  }
  return result;
}

// Only the host has an identity, a mount and access to the audit directory.
// Each forward call has its own Ax assertions, prompt history and sources.
export function makeLookup({ service, caller, imageId }) {
  return async function lookup(ai, { question, query, required = [] }) {
    if (
      !Array.isArray(required) ||
      !required.every((term) => typeof term === 'string' && term.trim())
    ) {
      throw new Error('Expected a list of nonempty literal phrases.');
    }
    required = [...required];
    const result = await service.search(
      { query, imageIds: [imageId], limit: 4 },
      caller
    );
    const receipt = result.receipts[0];
    if (result.receipts.length !== 1 || receipt.imageId !== imageId) {
      throw new Error('Expected exactly one receipt for the requested image.');
    }
    await service.verifyReceipt(receipt.receiptId);
    const abstain = (reason) => ({
      status: 'abstain',
      reason,
      receiptId: receipt.receiptId,
    });
    if (receipt.match !== 'all') return abstain('no-full-match');

    const choices = new Map();
    for (const hit of result.hits) {
      if (
        hit.imageId !== imageId ||
        hit.receiptId !== receipt.receiptId ||
        hit.stateRoot !== receipt.stateRoot ||
        hit.resultRoot !== receipt.resultRoot ||
        hit.planRoot !== receipt.planRoot ||
        hit.match !== 'all'
      ) {
        throw new Error('Hit does not belong to this search.');
      }
      const { objectId, stateRoot, start, end } = hit;
      const read = await service.get(
        { imageId, objectId, stateRoot, start, end },
        caller
      );
      if (
        read.content !== hit.excerpt ||
        read.start !== start ||
        read.end !== end
      ) {
        throw new Error('Excerpt does not match the authorized read.');
      }
      for (const line of lines(hit)) {
        choices.set('L' + (choices.size + 1), { ...line, objectId });
      }
    }
    if (!choices.size) return abstain('no-complete-line');

    const program = ax(
      '"Copy one complete line answering the question exactly as printed with its label. It must contain every required phrase. If none answers it, return NONE for both fields." question:string, constraints:json, sources:json -> label:string, quote:string'
    );
    function accepted({ label, quote }) {
      if (label === 'NONE' && quote === 'NONE') return true;
      const line = choices.get(label);
      return (
        !!line &&
        line.quote === quote &&
        required.every((term) => quote.includes(term))
      );
    }
    program.addAssert(
      accepted,
      'Copy a whole line with its matching label and the requested qualifiers, or return NONE for both fields.'
    );
    const sources = Array.from(choices, ([label, line]) => ({
      label,
      text: line.quote,
    }));
    const output = await program.forward(
      ai,
      { question, constraints: { required }, sources },
      { stream: false, maxRetries: 2 }
    );
    if (!accepted(output)) throw new Error('Unverified Ax output.');
    await service.verifyReceipt(receipt.receiptId);
    if (output.label === 'NONE') return abstain('no-answer');

    // Construct the answer from host-owned bytes. No free-form model claims
    // or model-supplied receipt IDs, file paths or offsets survive this step.
    const { quote, objectId, start, end } = choices.get(output.label);
    return {
      status: 'quoted',
      quote,
      evidence: {
        imageId,
        objectId,
        stateRoot: receipt.stateRoot,
        receiptId: receipt.receiptId,
        start,
        end,
      },
    };
  };
}
