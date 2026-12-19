import {
  OpenInferenceSpanKind,
  SemanticConventions,
} from '@arizeai/openinference-semantic-conventions';
import { SpanStatusCode } from '@opentelemetry/api';

// The host supplies the service, caller and tracer. Only the search request
// is tool input. Replay even when the host has disabled span recording.
export function createRetriever({ service, caller, tracer }) {
  return async function retrieve(request, parent) {
    const span = tracer.startSpan(
      'knolo.search',
      {
        attributes: {
          [SemanticConventions.OPENINFERENCE_SPAN_KIND]:
            OpenInferenceSpanKind.RETRIEVER,
        },
      },
      parent
    );
    let stage = 'search';
    try {
      const result = await service.search(request, caller);
      stage = 'replay';
      for (const { receiptId } of result.receipts) {
        await service.verifyReceipt(receiptId);
      }
      span.setAttributes({
        'knolo.hit_count': result.hits.length,
        'knolo.replayed_receipts': result.receipts.length,
        'knolo.partial_match': result.receipts.some(
          (r) => r.match === 'partial'
        ),
      });
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      // Exception messages and stack traces can contain queries or local paths.
      span.setAttribute('knolo.failure_stage', stage);
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  };
}
