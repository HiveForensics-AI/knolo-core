import type { KnoloSearchHit } from '@knolo/tools';
import type { LanguageModelMiddleware } from 'ai';

type WrapGenerate = NonNullable<LanguageModelMiddleware['wrapGenerate']>;
type CallParams = Parameters<WrapGenerate>[0]['params'];
type Source = Extract<
  Awaited<ReturnType<WrapGenerate>>['content'][number],
  { type: 'source' }
>;

export type KnoloMiddlewareOptions = {
  /** Passages to add per image. The default is 4. */
  limit?: number;
  /** Images to search. The default is every image the caller may read. */
  imageIds?: string[];
};

/** Search the last user message and answer from the passages it finds. */
export function retrievalMiddleware(
  search: (query: string) => Promise<KnoloSearchHit[]>,
  maxQueryBytes: number
): LanguageModelMiddleware {
  async function ground(
    params: CallParams
  ): Promise<{ params: CallParams; sources: Source[] }> {
    const index = params.prompt.map(({ role }) => role).lastIndexOf('user');
    const message = params.prompt[index];
    if (message?.role !== 'user') return { params, sources: [] };
    const query = queryFrom(
      message.content
        .map((part) => (part.type === 'text' ? part.text : ''))
        .join(' '),
      maxQueryBytes
    );
    const hits = query ? await search(query) : [];
    if (hits.length === 0) return { params, sources: [] };
    const prompt = [...params.prompt];
    prompt[index] = {
      ...message,
      content: [{ type: 'text', text: passages(hits) }, ...message.content],
    };
    return {
      params: { ...params, prompt },
      // The later calls of a tool loop repeat the question and its passages.
      sources: index === prompt.length - 1 ? hits.map(sourceFrom) : [],
    };
  }

  return {
    specificationVersion: 'v4',
    wrapGenerate: async ({ model, params }) => {
      const grounded = await ground(params);
      const result = await model.doGenerate(grounded.params);
      return { ...result, content: [...grounded.sources, ...result.content] };
    },
    wrapStream: async ({ model, params }) => {
      const grounded = await ground(params);
      const result = await model.doStream(grounded.params);
      let sources = grounded.sources;
      return {
        ...result,
        stream: result.stream.pipeThrough(
          new TransformStream({
            transform(part, controller) {
              if (part.type !== 'stream-start') {
                for (const source of sources) controller.enqueue(source);
                sources = [];
              }
              controller.enqueue(part);
            },
          })
        ),
      };
    },
  };
}

const ANY_TERM = ' OR';

/**
 * A chat message is not a query. Its quotes are not operators, it can be long,
 * and a passage can answer it without holding every word of it.
 */
function queryFrom(text: string, maxBytes: number): string {
  const query = text
    .normalize('NFKC')
    .replace(/["\s]+/gu, ' ')
    .trim();
  if (!query) return '';
  const kept = new TextEncoder()
    .encode(query)
    .subarray(0, maxBytes - ANY_TERM.length);
  // `stream` drops a character that the cut has split.
  return new TextDecoder().decode(kept, { stream: true }) + ANY_TERM;
}

function passages(hits: KnoloSearchHit[]): string {
  return [
    ...hits.map(
      ({ excerpt }, index) =>
        `<passage id="${index + 1}">\n${excerpt}\n</passage>`
    ),
    'Use these passages to answer the message below. Cite a passage you use by its number, like [1].',
  ].join('\n\n');
}

function sourceFrom(hit: KnoloSearchHit, index: number): Source {
  const passage = index + 1;
  return {
    type: 'source',
    sourceType: 'document',
    id: `${hit.receiptId}-${passage}`,
    mediaType: 'text/plain',
    title: titleOf(hit),
    providerMetadata: {
      knolo: {
        passage,
        imageId: hit.imageId,
        objectId: hit.objectId,
        stateRoot: hit.stateRoot,
        receiptId: hit.receiptId,
        start: hit.start,
        end: hit.end,
        match: hit.match,
      },
    },
  };
}

/** The first line of a passage: a heading, or the `source:` line of a box image. */
function titleOf(hit: KnoloSearchHit): string {
  const line = hit.excerpt.trimStart().split('\n', 1)[0] ?? '';
  const title = line.replace(/^(?:source: |#+ )/u, '').trim();
  return [...title].slice(0, 100).join('') || hit.objectId;
}
