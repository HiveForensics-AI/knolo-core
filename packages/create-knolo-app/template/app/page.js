'use client';

import { useState } from 'react';

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const NOOP = () => {};

function hasExoticBrand(value) {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {
      return true;
    }
  }
  try {
    const derived = PROMISE_THEN.call(value, NOOP, NOOP);
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, NOOP);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, NOOP);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, NOOP);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  if (BOXED_BIGINT_VALUE_OF !== undefined) {
    try {
      BOXED_BIGINT_VALUE_OF.call(value);
      return true;
    } catch {}
  }
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isArraySafe(value) {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function isRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function safeReadOwn(record, key) {
  try {
    return HAS_OWN.call(record, key) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

function safeFilterHits(value) {
  if (!isArraySafe(value)) return [];
  try {
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return [];
    }
    const out = [];
    for (let i = 0; i < len; i += 1) {
      if (!HAS_OWN.call(value, i)) return [];
      const item = value[i];
      if (isRecord(item)) {
        out.push(item);
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function readJsonPayload(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function formatScore(score) {
  return typeof score === 'number' && Number.isFinite(score)
    ? score.toFixed(3)
    : 'n/a';
}

export default function Home() {
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function sendMessage(event) {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || loading) return;

    setError('');
    setLoading(true);
    const nextMessages = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextMessages);
    setMessage('');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed }),
      });
      const payload = await readJsonPayload(response);

      if (!response.ok) {
        const rawError = isRecord(payload)
          ? safeReadOwn(payload, 'error')
          : undefined;
        const messageText =
          typeof rawError === 'string' && rawError.trim()
            ? rawError
            : `Request failed (HTTP ${response.status})`;
        setError(messageText);
        return;
      }

      if (!isRecord(payload)) {
        setError('Invalid response from server.');
        return;
      }
      const answer = safeReadOwn(payload, 'answer');
      if (typeof answer !== 'string') {
        setError('Invalid response from server.');
        return;
      }

      const hits = safeFilterHits(safeReadOwn(payload, 'hits'));

      setMessages([
        ...nextMessages,
        {
          role: 'assistant',
          content: answer,
          hits,
        },
      ]);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container">
      <h1>KnoLo Starter Chat</h1>
      <p>
        Ask a question about the local files in <code>/docs</code>.
      </p>

      <div className="messages">
        {messages.map((item, idx) => (
          <article key={idx} className={`message ${item.role}`}>
            <strong>{item.role === 'user' ? 'You' : 'Assistant'}</strong>
            <p>{item.content}</p>

            {item.role === 'assistant' &&
              isArraySafe(item.hits) &&
              item.hits.length > 0 && (
                <section className="sources">
                  <h3>Sources</h3>
                  <ul>
                    {item.hits.map((hit, hitIndex) => (
                      <li key={`${idx}-${hitIndex}`}>
                        <details>
                          <summary>
                            {hit.title} {hit.path ? `(${hit.path})` : ''} -
                            score {formatScore(hit.score)}
                          </summary>
                          <p>{hit.snippet}</p>
                        </details>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
          </article>
        ))}
      </div>

      {error && <p className="error">{error}</p>}

      <form onSubmit={sendMessage} className="composer">
        <input
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="What do these docs cover?"
        />
        <button type="submit" disabled={loading}>
          {loading ? 'Thinking...' : 'Send'}
        </button>
      </form>
    </main>
  );
}
