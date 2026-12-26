import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { AGENT_FILE_BYTE_CAP } from './limits.js';

/** What people and the agent wrote in one session file. */
export type AgentSession = {
  agent: string;
  title?: string;
  cwd?: string;
  createdAt?: string;
  updatedAt?: string;
  turns: AgentTurn[];
};

export type AgentTurn = {
  line: number;
  text: string;
  when?: string;
  /** Set when a copy of the session keeps the same id for this turn. */
  id?: string;
};

type Row = { line: number; value: Record<string, unknown> };

type SessionFormat = {
  fileName: RegExp;
  read(rows: AsyncIterable<Row>): Promise<AgentSession>;
};

const FORMATS: readonly SessionFormat[] = [
  // Claude Code: ~/.claude/projects/<project>/<session id>.jsonl. The files of
  // its subagents are named agent-<id>.jsonl and are left out.
  {
    fileName: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jsonl$/u,
    read: readClaude,
  },
  // Codex CLI: ~/.codex/sessions/<year>/<month>/<day>/rollout-<time>-<id>.jsonl
  { fileName: /^rollout-.+\.jsonl$/u, read: readCodex },
];

/** Returns null for a file that is not a session of a known agent. */
export async function readAgentSession(
  filePath: string
): Promise<AgentSession | null> {
  const name = path.basename(filePath);
  const format = FORMATS.find((item) => item.fileName.test(name));
  if (!format) return null;
  const session = await format.read(readRows(filePath));
  return session.turns.length > 0 ? session : null;
}

async function* readRows(filePath: string): AsyncGenerator<Row> {
  const chunks: AsyncIterable<string> = createReadStream(filePath, {
    encoding: 'utf8',
    end: AGENT_FILE_BYTE_CAP - 1,
  });
  let line = 1;
  let parts: string[] = [];
  for await (const chunk of chunks) {
    const pieces = chunk.split('\n');
    for (const [index, piece] of pieces.entries()) {
      if (index > 0) {
        const value = parseRow(parts.join(''));
        if (value) yield { line, value };
        line += 1;
        parts = [];
      }
      parts.push(piece);
    }
  }
  const value = parseRow(parts.join(''));
  if (value) yield { line, value };
}

// Undefined for a blank line, a cut line, or one that is still being written.
function parseRow(json: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(json);
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

async function readClaude(rows: AsyncIterable<Row>): Promise<AgentSession> {
  const session: AgentSession = { agent: 'claude', turns: [] };
  let namedByUser = false;
  for await (const { line, value } of rows) {
    if (value.type === 'custom-title') {
      session.title = text(value.customTitle) ?? session.title;
      namedByUser = true;
    } else if (value.type === 'ai-title' && !namedByUser) {
      session.title = text(value.aiTitle) ?? session.title;
    }
    // Skill bodies and notes for the model, summaries that replace turns which
    // are already here, subagents, and messages that the client made up.
    if (value.isMeta || value.isCompactSummary || value.isSidechain) continue;
    if (value.isApiErrorMessage) continue;
    const said = blockTexts(claudeContent(value))
      .map(promptText)
      .filter((item) => item.length > 0)
      .join('\n');
    if (!said) continue;
    session.cwd ??= text(value.cwd);
    const when = text(value.timestamp);
    addTurn(session, { line, text: said, when, id: text(value.uuid) });
  }
  return session;
}

function addTurn(session: AgentSession, turn: AgentTurn): void {
  session.createdAt ??= turn.when;
  session.updatedAt = turn.when ?? session.updatedAt;
  session.turns.push(turn);
}

function claudeContent(row: Record<string, unknown>): unknown {
  const { type, message, attachment } = row;
  if (type === 'user' || type === 'assistant') {
    return isRecord(message) ? message.content : undefined;
  }
  // What the user typed while the agent was working.
  return isRecord(attachment) &&
    attachment.type === 'queued_command' &&
    attachment.commandMode === 'prompt'
    ? attachment.prompt
    : undefined;
}

function promptText(block: string): string {
  const trimmed = block.trim();
  if (trimmed.startsWith('[Request interrupted by user')) return '';
  if (!isInjected(trimmed)) return trimmed;
  const command = /<command-name>([^<]+)</u.exec(trimmed)?.[1]?.trim();
  const args = /<command-args>([^]*)<\/command-args>/u
    .exec(trimmed)?.[1]
    ?.trim();
  return command && args ? `${command} ${args}` : '';
}

// Agents add context to a message inside tags such as <system-reminder> or
// <ide_opened_file>. HTML element names have no hyphen or underscore.
function isInjected(block: string): boolean {
  return (
    /^<[a-z]+[-_][a-z_-]+>/u.test(block) &&
    /<\/[a-z]+[-_][a-z_-]+>$/u.test(block)
  );
}

async function readCodex(rows: AsyncIterable<Row>): Promise<AgentSession> {
  const session: AgentSession = { agent: 'codex', turns: [] };
  let origin: string | undefined;
  for await (const { line, value } of rows) {
    const { type, payload } = value;
    if (!isRecord(payload)) continue;
    if (type === 'session_meta') {
      const { source } = payload;
      if (isRecord(source) && (source.subagent ?? source.internal)) break;
      session.cwd ??= text(payload.cwd);
      // A fork starts with its own metadata, then a copy of the first session.
      if (session.turns.length === 0) origin = text(payload.id) ?? origin;
    }
    // The model also gets AGENTS.md and the environment as user messages. Only
    // the events hold what the user saw.
    if (type !== 'event_msg') continue;
    const said = codexText(payload)?.trim();
    if (!said) continue;
    addTurn(session, {
      line,
      text: said,
      when: text(value.timestamp),
      // Codex writes no id for a message, and a copy has a new time.
      id: digestOf([origin, session.turns.length, said]),
    });
  }
  return session;
}

function codexText(event: Record<string, unknown>): string | undefined {
  // The history of a session has one of two forms. The first has an event for
  // each message, the second an event for each item that is complete.
  if (event.type === 'user_message') return codexPrompt(text(event.message));
  if (event.type === 'agent_message') return codexAnswer(text(event.message));
  const { item } = event;
  if (event.type !== 'item_completed' || !isRecord(item)) return undefined;
  if (item.type === 'Plan') return text(item.text);
  const message = blockTexts(item.content).join('\n');
  if (item.type === 'UserMessage') return codexPrompt(message);
  if (item.type === 'AgentMessage') return codexAnswer(message);
  return undefined;
}

// An editor puts the open files and the selection in front of the message.
function codexPrompt(message = ''): string {
  const heading = '## My request for Codex:';
  const at = message.indexOf(heading);
  return promptText(at < 0 ? message : message.slice(at + heading.length));
}

// Codex can import the sessions of another agent. The tool calls in them become
// messages.
function codexAnswer(message = ''): string {
  return /^(?:\[external_agent_tool_|<EXTERNAL SESSION IMPORTED>$)/u.test(
    message
  )
    ? ''
    : message;
}

function digestOf(parts: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function blockTexts(content: unknown): string[] {
  if (typeof content === 'string') return [content];
  if (!Array.isArray(content)) return [];
  return content.flatMap((block: unknown) =>
    isRecord(block) &&
    (block.type === 'text' || block.type === 'Text') &&
    typeof block.text === 'string'
      ? [block.text]
      : []
  );
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
