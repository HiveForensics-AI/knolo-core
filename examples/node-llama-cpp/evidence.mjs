// Single pinned image. The host chooses its caller and required lookups.
// A Knolo receipt covers a result page, not the subset sent to a model.
export async function readGroups({ service, caller, imageId, queries }) {
  if (!Array.isArray(queries) || queries.length < 1 || queries.length > 3) {
    throw new RangeError('Expected one to three required queries.');
  }
  const pin = service.readAuthorizedMount(imageId, caller);
  const groups = [];
  for (const query of queries) {
    const { hits, receipts } = await service.search(
      { imageIds: [imageId], query, limit: 3 },
      caller
    );
    const [proof] = receipts;
    if (
      receipts.length !== 1 ||
      proof.imageId !== imageId ||
      proof.stateRoot !== pin.stateRoot ||
      hits.length > 3
    ) {
      throw new Error('Expected a single pinned result page.');
    }
    await service.verifyReceipt(proof.receiptId);
    if (proof.match !== 'all' || !hits.length) {
      return { abstain: 'incomplete-match', group: groups.length + 1 };
    }
    const options = [];
    for (const [i, hit] of hits.entries()) {
      if (
        hit.receiptId !== proof.receiptId ||
        hit.imageId !== imageId ||
        hit.stateRoot !== proof.stateRoot ||
        hit.match !== proof.match ||
        hit.planRoot !== proof.planRoot ||
        hit.resultRoot !== proof.resultRoot
      ) {
        throw new Error('Hit does not belong to the verified page.');
      }
      const { objectId, start, end, stateRoot, receiptId } = hit;
      const object = pin.image.objects.find((item) => item.id === objectId);
      // Excerpts may end inside an exception clause. Omit partial chunks.
      if (!object || start !== 0 || end !== object.bytes.byteLength) continue;
      const read = await service.get(
        { imageId, stateRoot, objectId, start, end },
        caller
      );
      if (
        read.imageId !== imageId ||
        read.stateRoot !== stateRoot ||
        read.objectId !== objectId ||
        read.start !== start ||
        read.end !== end ||
        read.content !== hit.excerpt ||
        !read.content.trim() ||
        !Buffer.from(read.content).equals(object.bytes)
      ) {
        throw new Error('The complete read differs from the search hit.');
      }
      options.push({
        rank: i + 1,
        text: read.content,
        citation: { imageId, objectId, stateRoot, receiptId, start, end },
      });
    }
    if (!options.length)
      return { abstain: 'no-whole-chunk', group: groups.length + 1 };
    groups.push(options);
  }
  return { groups };
}

export function chatEncoder(model, wrapper) {
  return (text) => {
    const { contextText } = wrapper.generateContextState({
      chatHistory: [
        { type: 'user', text },
        { type: 'model', response: [] },
      ],
    });
    return contextText.tokenize(model.tokenizer);
  };
}

function render(task, selected) {
  const unique = new Map();
  const sources = selected.map(({ text, rank, citation }, index) => {
    const key = citation.objectId;
    if (!unique.has(key)) unique.set(key, { ref: unique.size + 1, text });
    return { group: index + 1, rank, ref: unique.get(key).ref, ...citation };
  });
  const prompt = [
    'Read the reference cards.',
    ...Array.from(unique.values(), (record) => record.text),
    '',
    task,
  ].join('\n');
  return { prompt, sources, cards: selected.map((hit) => hit.text) };
}

// At most 3 x 3 x 3 complete prompts. Tokenization may cross text
// boundaries, so adding individual snippet lengths would be inaccurate.
export async function prepareInput({
  service,
  caller,
  imageId,
  queries,
  task,
  encode,
  contextSize,
  reserve,
}) {
  if (
    ![contextSize, reserve].every(Number.isSafeInteger) ||
    reserve < 1 ||
    reserve >= contextSize ||
    typeof task !== 'string' ||
    !task.trim()
  ) {
    throw new RangeError(
      'Expected a task and a positive reply allowance below the window.'
    );
  }
  const result = await readGroups({ service, caller, imageId, queries });
  if (result.abstain) return result;
  let choices = [[]];
  for (const options of result.groups) {
    choices = choices.flatMap((list) =>
      options.map((option) => [...list, option])
    );
  }

  let best;
  let smallest = Infinity;
  let first;
  for (const chosen of choices) {
    const { prompt, sources, cards } = render(task, chosen);
    const tokens = encode(prompt);
    if (!Array.isArray(tokens) || tokens.length === 0) {
      throw new Error('Expected a nonempty token array from the chat wrapper.');
    }
    const cost = tokens.length;
    first ??= cost;
    smallest = Math.min(smallest, cost);
    if (cost + reserve > contextSize) continue;
    const rank = sources.reduce((n, hit) => n + hit.rank, 0);
    if (
      !best ||
      rank < best.rank ||
      (rank === best.rank && cost < best.tokens.length)
    ) {
      best = { tokens, rank, sources, cards };
    }
  }
  if (!best) return { abstain: 'window', smallest, first };

  // A later lookup can rotate an older audit file out of the directory.
  // Recheck the chosen pages after the last write and before inference.
  for (const source of best.sources)
    await service.verifyReceipt(source.receiptId);
  const [pin] = await service.verify(imageId, caller);
  if (!pin.valid || pin.stateRoot !== best.sources[0].stateRoot) {
    throw new Error('Mount changed during retrieval.');
  }
  return {
    tokens: best.tokens,
    sources: best.sources,
    cards: best.cards,
    first,
    reserve,
  };
}
