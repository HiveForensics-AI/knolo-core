'use client';

import { useState } from 'react';

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
        const messageText =
          isRecord(payload) &&
          typeof payload.error === 'string' &&
          payload.error.trim()
            ? payload.error
            : `Request failed (HTTP ${response.status})`;
        setError(messageText);
        return;
      }

      if (!isRecord(payload) || typeof payload.answer !== 'string') {
        setError('Invalid response from server.');
        return;
      }

      const hits = Array.isArray(payload.hits)
        ? payload.hits.filter(isRecord)
        : [];

      setMessages([
        ...nextMessages,
        {
          role: 'assistant',
          content: payload.answer,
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
      <p>Ask a question about the local files in <code>/docs</code>.</p>

      <div className="messages">
        {messages.map((item, idx) => (
          <article key={idx} className={`message ${item.role}`}>
            <strong>{item.role === 'user' ? 'You' : 'Assistant'}</strong>
            <p>{item.content}</p>

            {item.role === 'assistant' &&
              Array.isArray(item.hits) &&
              item.hits.length > 0 && (
                <section className="sources">
                  <h3>Sources</h3>
                  <ul>
                    {item.hits.map((hit, hitIndex) => (
                      <li key={`${idx}-${hitIndex}`}>
                        <details>
                          <summary>
                            {hit.title} {hit.path ? `(${hit.path})` : ''} — score{' '}
                            {formatScore(hit.score)}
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
