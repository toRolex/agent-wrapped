import zlib from 'node:zlib'
import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const ALL_SOURCES = ['codex', 'claude', 'pi', 'opencode', 'gemini', 'cursor', 'antigravity'];
const ALLOWED_SOURCE_SET = new Set(ALL_SOURCES);

const EDIT_TOOL_NAMES = new Set([
  'edit',
  'write',
  'multiedit',
  'multi_edit',
  'notebookedit',
  'notebook_edit',
  'apply_patch',
  'patch',
  'write_file',
  'edit_file',
  'create_file',
  'replace',
  'replace_file_content',
  'multi_replace_file_content',
  'str_replace_editor',
  'str_replace',
  'strreplace',
  'search_replace',
  'write_to_file',
  'file_edit',
  'file_write',
]);

const SYSTEM_CONTEXT_PATTERNS = [
  /^<environment_context>[\s\S]*<\/environment_context>$/,
  /^<user_instructions>[\s\S]*<\/user_instructions>$/,
  /^<permissions instructions>[\s\S]*<\/permissions instructions>$/,
  /^<collaboration_mode>[\s\S]*<\/collaboration_mode>$/,
  /^<INSTRUCTIONS>[\s\S]*<\/INSTRUCTIONS>$/,
  /^<turn_aborted>[\s\S]*<\/turn_aborted>$/,
  /^<system-reminder>[\s\S]*<\/system-reminder>$/,
  /^<local-command-stdout>[\s\S]*<\/local-command-stdout>$/,
  /^<local-command-caveat>[\s\S]*<\/local-command-caveat>$/,
  /^<command-name>[\s\S]*<\/command-name>$/,
  /^# AGENTS\.md instructions for /m,
];

function hashShort(...parts) {
  const h = createHash('sha256');
  for (const part of parts) {
    h.update(String(part ?? ''));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 16);
}

function makeEventId(source, sessionKey, kind, discriminator) {
  return `${source}:${sessionKey}:${kind}:${discriminator}`;
}

function parseTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? Math.trunc(value * 1000) : Math.trunc(value);
  }
  if (typeof value === 'string' && value.length > 0) {
    const asNum = Number(value);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum < 1e12 ? Math.trunc(asNum * 1000) : Math.trunc(asNum);
    }
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return Math.trunc(parsed);
    }
  }
  return null;
}

function toNonNegInt(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.trunc(value);
}

function normalizeModel(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeProject(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isEditToolName(name) {
  if (typeof name !== 'string' || name.length === 0) return false;
  const lower = name.trim().toLowerCase();
  if (EDIT_TOOL_NAMES.has(lower)) return true;
  const lastSegment = lower.split(/[.:/]/).pop();
  return Boolean(lastSegment && EDIT_TOOL_NAMES.has(lastSegment));
}

function stripSystemTags(text) {
  return text
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .trim();
}

function isSystemContext(text) {
  const trimmed = text.trim();
  if (trimmed.length === 0) return true;
  for (const pattern of SYSTEM_CONTEXT_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }
  return false;
}

function extractUserText(content) {
  if (typeof content === 'string') {
    const cleaned = stripSystemTags(content);
    return isSystemContext(cleaned) ? null : cleaned;
  }
  if (!Array.isArray(content)) return null;

  const chunks = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    const type = block.type;
    if (type === 'tool_result' || type === 'tool_use' || type === 'thinking' || type === 'reasoning') {
      continue;
    }
    if ((type === 'text' || type === 'input_text' || type === undefined) && typeof block.text === 'string') {
      const cleaned = stripSystemTags(block.text);
      if (!isSystemContext(cleaned)) {
        chunks.push(cleaned);
      }
    }
  }
  if (chunks.length === 0) return null;
  const joined = chunks.join('\n').trim();
  return joined.length > 0 && !isSystemContext(joined) ? joined : null;
}

function extractAssistantText(content) {
  if (typeof content === 'string') {
    const trimmed = content.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (!Array.isArray(content)) return null;

  const chunks = [];
  for (const block of content) {
    if (!block || typeof block !== 'object') continue;
    if (block.thought === true) continue;
    const type = block.type;
    if (
      type === 'thinking' ||
      type === 'redacted_thinking' ||
      type === 'reasoning' ||
      type === 'tool_use' ||
      type === 'toolCall' ||
      type === 'tool_call' ||
      type === 'tool_result'
    ) {
      continue;
    }
    if (
      (type === 'text' || type === 'output_text' || type === undefined) &&
      typeof block.text === 'string'
    ) {
      const trimmed = block.text.trim();
      if (trimmed.length > 0) chunks.push(trimmed);
    }
  }
  if (chunks.length === 0) return null;
  return chunks.join('\n').trim() || null;
}

function hasAnyUsage(u) {
  return u.input > 0 || u.cache > 0 || u.write > 0 || u.output > 0 || u.think > 0;
}

async function safeDirExists(dirPath) {
  try {
    const st = await stat(dirPath);
    return st.isDirectory();
  } catch {
    return false;
  }
}

async function safeSubdirNoSymlink(dirPath, stats) {
  try {
    const lst = await lstat(dirPath);
    if (lst.isSymbolicLink()) {
      stats.skipped += 1;
      return false;
    }
    return lst.isDirectory();
  } catch {
    return false;
  }
}

async function walkFiles(baseDir, { maxDepth, matchFile, stats, checkBaseSymlink = true }) {
  const results = [];
  if (checkBaseSymlink) {
    if (!(await safeSubdirNoSymlink(baseDir, stats))) return results;
  } else if (!(await safeDirExists(baseDir))) {
    return results;
  }

  async function descend(dir, depth) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      stats.skipped += 1;
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        stats.skipped += 1;
        continue;
      }
      if (entry.isDirectory()) {
        if (depth < maxDepth) {
          await descend(fullPath, depth + 1);
        }
        continue;
      }
      if (entry.isFile()) {
        if (matchFile(entry.name, fullPath)) {
          results.push(fullPath);
        }
      }
    }
  }

  await descend(baseDir, 0);
  return results;
}

async function readTextFile(filePath, stats) {
  try {
    const lst = await lstat(filePath);
    if (lst.isSymbolicLink() || !lst.isFile()) {
      stats.skipped += 1;
      return null;
    }
    if (filePath.endsWith('.gz') || filePath.endsWith('.zst')) {
      const decode = filePath.endsWith('.gz') ? zlib.gunzipSync : zlib.zstdDecompressSync;
      if (!decode) { stats.skipped++; return null; }
      return decode(await readFile(filePath), {maxOutputLength: 268435456}).toString('utf8');
    }
    return await readFile(filePath, 'utf8');
  } catch {
    stats.skipped += 1;
    return null;
  }
}

function parseJsonLines(content, stats) {
  const records = [];
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object') {
        records.push(parsed);
      } else {
        stats.malformed += 1;
      }
    } catch {
      stats.malformed += 1;
    }
  }
  return records;
}

function fallbackSessionFromPath(filePath) {
  const base = path.basename(filePath).replace(/\.(gz|zst)$/, '').replace(/\.jsonl?$/, '');
  const uuidMatch = base.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  if (uuidMatch) return uuidMatch[0];
  return base;
}

function extractCodexUsageNumbers(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawInput = toNonNegInt(raw.input_tokens ?? raw.input);
  const cache = toNonNegInt(
    raw.cached_input_tokens ?? raw.cache_read_input_tokens ?? raw.cache_read ?? raw.cache
  );
  const write = toNonNegInt(
    raw.cache_creation_input_tokens ?? raw.cache_write_input_tokens ?? raw.cache_write ?? raw.write
  );
  const rawOutput = toNonNegInt(raw.output_tokens ?? raw.output);
  const think = toNonNegInt(raw.reasoning_output_tokens ?? raw.reasoning_tokens ?? raw.thinking_tokens ?? raw.think);
  const input = Math.max(0, rawInput - cache);
  const output = Math.max(rawOutput, think);
  return { input, cache, write, output, think, rawInput, rawOutput };
}

function collectCodexRecords(records, filePath, emit) {
  let rawSessionId = null;
  let project = null;
  let currentModel = null;

  for (const rec of records) {
    if (rec.type === 'session_meta' && rec.payload && typeof rec.payload === 'object') {
      if (typeof rec.payload.id === 'string' && rec.payload.id.length > 0) {
        rawSessionId = rec.payload.id;
      }
      if (!project) project = normalizeProject(rec.payload.cwd);
      if (!currentModel) currentModel = normalizeModel(rec.payload.model);
      break;
    }
  }
  const sessionKey = rawSessionId || fallbackSessionFromPath(filePath);
  const session = `codex:${sessionKey}`;

  const firstModern = records.find(
    (rec) =>
      rec.type === 'token_usage_record' ||
      (rec.type === 'event_msg' && rec.payload?.type === 'token_usage_record')
  );

  const modernAt = firstModern ? parseTimestamp(firstModern.timestamp ?? firstModern.payload?.timestamp) : null;
  const meta = records.find(row=>row.type==='session_meta')?.payload;
  const delegated = !!meta?.source?.subagent || /subagent|automati|delegate/.test(meta?.thread_source||'');
  let turnStartAt = null;
  let turnStartId = null;
  let prevTotal = null;
  const seenUsageIds = new Set();
  const seenToolCallIds = new Set();
  const recentPrompts = [];
  const recentReplies = [];
  const seqCounters = new Map();

  function nextSeq(kind, at) {
    const key = `${kind}:${at}`;
    const count = seqCounters.get(key) || 0;
    seqCounters.set(key, count + 1);
    return count;
  }

  function isRecentDup(list, text, at) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const item = list[i];
      if (Math.abs(at - item.at) > 5000) break;
      if (item.text === text) return true;
    }
    return false;
  }

  function emitPrompt(text, at) {
    if (!text || at === null) return;
    if (delegated || isRecentDup(recentPrompts, text, at)) return;
    recentPrompts.push({ text, at });
    const seq = nextSeq('prompt', at);
    const id = makeEventId('codex', sessionKey, 'prompt', hashShort(at, seq, text));
    const ev = { kind: 'prompt', session, at, id, source: 'codex', text };
    if (project) ev.project = project;
    emit(ev);
  }

  function emitReply(text, at, model) {
    if (!text || at === null) return;
    if (isRecentDup(recentReplies, text, at)) return;
    recentReplies.push({ text, at });
    const seq = nextSeq('reply', at);
    const id = makeEventId('codex', sessionKey, 'reply', hashShort(at, seq, text));
    const ev = { kind: 'reply', session, at, id, source: 'codex', text };
    const m = normalizeModel(model) || currentModel;
    if (m) ev.model = m;
    emit(ev);
  }

  function emitUsage(u, at, model, nativeId) {
    if (!u || !hasAnyUsage(u) || at === null) return;
    const m = normalizeModel(model) || currentModel || 'unknown';
    if (nativeId) {
      if (seenUsageIds.has(nativeId)) return;
      seenUsageIds.add(nativeId);
    }
    const disc = nativeId
      ? hashShort(nativeId)
      : hashShort(at, nextSeq('usage', at), m, u.input, u.cache, u.write, u.output, u.think);
    emit({
      kind: 'usage',
      session,
      at,
      id: makeEventId('codex', sessionKey, 'usage', disc),
      source: 'codex',
      model: m,
      input: u.input,
      cache: u.cache,
      write: u.write,
      output: u.output,
      think: u.think,
    });
  }

  function emitEdit(at, toolCallId, toolName) {
    if (at === null) return;
    if (toolCallId) {
      if (seenToolCallIds.has(toolCallId)) return;
      seenToolCallIds.add(toolCallId);
    }
    const disc = toolCallId
      ? hashShort(toolCallId)
      : hashShort(at, nextSeq('edit', at), toolName);
    const ev = {
      kind: 'edit',
      session,
      at,
      id: makeEventId('codex', sessionKey, 'edit', disc),
      source: 'codex',
    };
    if (project) ev.project = project;
    emit(ev);
  }

  for (const rec of records) {
    const at = parseTimestamp(rec.timestamp ?? rec.payload?.timestamp);
    const payload = rec.payload && typeof rec.payload === 'object' ? rec.payload : null;

    if (rec.type === 'session_meta' && payload) {
      project = normalizeProject(payload.cwd) || project;
      currentModel = normalizeModel(payload.model) || currentModel;
      continue;
    }

    if (rec.type === 'turn_context' && payload) {
      project = normalizeProject(payload.cwd) || project;
      currentModel = normalizeModel(payload.model) || currentModel;
      continue;
    }

    if (rec.type === 'token_usage_record' && payload) {
      const rawUsage = payload.usage || payload.token_usage || payload.last_token_usage || payload;
      const u = extractCodexUsageNumbers(rawUsage);
      const nativeId = payload.response_id || payload.id || null;
      emitUsage(u, at, payload.model, nativeId);
      continue;
    }

    if (rec.type === 'event_msg' && payload) {
      const ptype = payload.type;
      if (ptype === 'user_message') {
        const text = extractUserText(payload.message ?? payload.text);
        emitPrompt(text, at);
      } else if (ptype === 'agent_message') {
        const text = extractAssistantText(payload.message ?? payload.text);
        emitReply(text, at, payload.model);
      } else if (ptype === 'task_started' || ptype === 'turn_started') {
        if (at !== null) {
          turnStartAt = at;
          turnStartId = payload.turn_id ?? payload.id ?? null;
        }
      } else if (ptype === 'turn_aborted' || ptype === 'task_aborted') {
        turnStartAt = null;
        turnStartId = null;
      } else if (ptype === 'task_complete' || ptype === 'turn_complete') {
        const completeTurnId = payload.turn_id ?? payload.id ?? null;
        const idMatch = !turnStartId || !completeTurnId || turnStartId === completeTurnId;
        if (turnStartAt !== null && at !== null && at >= turnStartAt && idMatch) {
          const disc = completeTurnId
            ? hashShort(completeTurnId, turnStartAt, at)
            : hashShort(turnStartAt, at, nextSeq('span', at));
          emit({
            kind: 'span',
            session,
            at,
            start: turnStartAt,
            id: makeEventId('codex', sessionKey, 'span', disc),
            source: 'codex',
          });
        }
        turnStartAt = null;
        turnStartId = null;
      } else if (ptype === 'token_usage_record') {
        const rawUsage = payload.usage || payload.token_usage || payload.last_token_usage || payload;
        const u = extractCodexUsageNumbers(rawUsage);
        const nativeId = payload.response_id || payload.id || null;
        emitUsage(u, at, payload.model, nativeId);
      } else if (ptype === 'token_count' && (modernAt === null || at < modernAt - 1000)) {
        const info = payload.info;
        if (!info || typeof info !== 'object') continue;
        const total = info.total_token_usage ? extractCodexUsageNumbers(info.total_token_usage) : null;
        const last = info.last_token_usage ? extractCodexUsageNumbers(info.last_token_usage) : null;

        if (total) {
          if (
            prevTotal &&
            total.rawInput === prevTotal.rawInput &&
            total.cache === prevTotal.cache &&
            total.write === prevTotal.write &&
            total.rawOutput === prevTotal.rawOutput &&
            total.think === prevTotal.think
          ) {
            continue;
          }
          let delta;
          if (
            prevTotal &&
            total.rawInput >= prevTotal.rawInput &&
            total.cache >= prevTotal.cache &&
            total.write >= prevTotal.write &&
            total.rawOutput >= prevTotal.rawOutput &&
            total.think >= prevTotal.think
          ) {
            const dRawInput = total.rawInput - prevTotal.rawInput;
            const dCache = total.cache - prevTotal.cache;
            const dWrite = total.write - prevTotal.write;
            const dRawOutput = total.rawOutput - prevTotal.rawOutput;
            const dThink = total.think - prevTotal.think;
            delta = {
              input: Math.max(0, dRawInput - dCache),
              cache: dCache,
              write: dWrite,
              output: Math.max(dRawOutput, dThink),
              think: dThink,
            };
          } else if (last) {
            delta = last;
          } else {
            delta = total;
          }
          prevTotal = total;
          emitUsage(delta, at, payload.model, null);
        } else if (last) {
          emitUsage(last, at, payload.model, null);
        }
      }
      continue;
    }

    if (rec.type === 'response_item' && payload) {
      if (payload.type === 'message') {
        if (payload.role === 'user') {
          const text = extractUserText(payload.content);
          emitPrompt(text, at);
        } else if (payload.role === 'assistant') {
          const text = extractAssistantText(payload.content);
          emitReply(text, at, payload.model);
        }
      } else if (payload.type === 'function_call' || payload.type === 'custom_tool_call') {
        if (isEditToolName(payload.name)) {
          emitEdit(at, payload.call_id || payload.id || null, payload.name);
        }
      }
    }
  }
}

async function collectCodex(root, emit, stats) {
  const codexRoot = path.join(root, '.codex');
  if (!(await safeDirExists(codexRoot))) return;

  const sessionFiles = await walkFiles(path.join(codexRoot, 'sessions'), {
    maxDepth: 4,
    matchFile: (name) => /\.jsonl(?:\.(?:gz|zst))?$/.test(name),
    stats,
  });
  const archivedFiles = await walkFiles(path.join(codexRoot, 'archived_sessions'), {
    maxDepth: 2,
    matchFile: (name) => /\.jsonl(?:\.(?:gz|zst))?$/.test(name),
    stats,
  });

  for (const filePath of [...sessionFiles, ...archivedFiles]) {
    const content = await readTextFile(filePath, stats);
    if (content === null) continue;
    stats.files += 1;
    const records = parseJsonLines(content, stats);
    collectCodexRecords(records, filePath, emit);
  }
}

function collectClaudeRecords(records, filePath, emit) {
  let rawSessionId = null;
  let defaultProject = null;
  for (const rec of records) {
    if (!rawSessionId && typeof rec.sessionId === 'string' && rec.sessionId.length > 0) {
      rawSessionId = rec.sessionId;
    }
    if (!defaultProject) {
      defaultProject = normalizeProject(rec.cwd);
    }
    if (rawSessionId && defaultProject) break;
  }
  const sessionKey = rawSessionId || fallbackSessionFromPath(filePath);
  const isChild = filePath.split(path.sep).includes('subagents');
  const session = isChild ? 'claude:' + sessionKey + ':' + path.basename(filePath) : 'claude:' + sessionKey;

  const assistantGroups = new Map();
  const assistantOrder = [];
  const seenPromptIds = new Set();

  for (const rec of records) {
    const at = parseTimestamp(rec.timestamp);
    const project = normalizeProject(rec.cwd) || defaultProject;

    if (rec.type === 'user') {
      if (isChild || rec.isMeta === true || rec.isSidechain === true) continue;
      if (at === null) continue;
      const msg = rec.message && typeof rec.message === 'object' ? rec.message : null;
      if (!msg) continue;
      const text = extractUserText(msg.content);
      if (!text) continue;
      const nativeId = rec.uuid || null;
      if (nativeId && seenPromptIds.has(nativeId)) continue;
      if (nativeId) seenPromptIds.add(nativeId);
      const disc = nativeId ? hashShort(nativeId) : hashShort(at, text);
      const ev = {
        kind: 'prompt',
        session,
        at,
        id: makeEventId('claude', sessionKey, 'prompt', disc),
        source: 'claude',
        text,
      };
      if (project) ev.project = project;
      emit(ev);
      continue;
    }

    if (rec.type === 'assistant') {
      const msg = rec.message && typeof rec.message === 'object' ? rec.message : null;
      if (!msg) continue;
      const responseKey =
        (typeof msg.id === 'string' && msg.id.length > 0 && msg.id) ||
        (typeof rec.requestId === 'string' && rec.requestId.length > 0 && rec.requestId) ||
        (typeof rec.uuid === 'string' && rec.uuid.length > 0 && rec.uuid) ||
        hashShort(at, assistantOrder.length);

      let group = assistantGroups.get(responseKey);
      if (!group) {
        group = {
          responseKey,
          at,
          model: null,
          project,
          textParts: [],
          textSet: new Set(),
          usage: null,
          edits: new Map(),
        };
        assistantGroups.set(responseKey, group);
        assistantOrder.push(group);
      }

      if (at !== null && (group.at === null || at >= group.at)) {
        group.at = at;
      }
      const model = normalizeModel(msg.model);
      if (model && model !== '<synthetic>') {
        group.model = model;
      }
      if (project) group.project = project;

      const content = msg.content;
      if (typeof content === 'string') {
        const trimmed = content.trim();
        if (trimmed.length > 0 && !group.textSet.has(trimmed)) {
          group.textSet.add(trimmed);
          group.textParts.push(trimmed);
        }
      } else if (Array.isArray(content)) {
        for (const block of content) {
          if (!block || typeof block !== 'object') continue;
          if (block.type === 'text' && typeof block.text === 'string') {
            const trimmed = block.text.trim();
            if (trimmed.length > 0 && !group.textSet.has(trimmed)) {
              group.textSet.add(trimmed);
              group.textParts.push(trimmed);
            }
          } else if (block.type === 'tool_use' && isEditToolName(block.name)) {
            const toolId =
              (typeof block.id === 'string' && block.id.length > 0 && block.id) ||
              `${responseKey}:edit:${group.edits.size}`;
            if (!group.edits.has(toolId)) {
              group.edits.set(toolId, { at: at ?? group.at, project: project || group.project });
            }
          }
        }
      }

      if (msg.usage && typeof msg.usage === 'object') {
        const u = msg.usage;
        const input = toNonNegInt(u.input_tokens);
        const cache = toNonNegInt(u.cache_read_input_tokens);
        const write = toNonNegInt(u.cache_creation_input_tokens);
        const think = toNonNegInt(u.thinking_tokens ?? u.reasoning_tokens);
        const output = Math.max(toNonNegInt(u.output_tokens), think);
        if (!group.usage) {
          group.usage = { input, cache, write, output, think };
        } else {
          group.usage.input = Math.max(group.usage.input, input);
          group.usage.cache = Math.max(group.usage.cache, cache);
          group.usage.write = Math.max(group.usage.write, write);
          group.usage.output = Math.max(group.usage.output, output);
          group.usage.think = Math.max(group.usage.think, think);
        }
      }
    }
  }

  for (const group of assistantOrder) {
    if (group.at === null) continue;
    const replyText = group.textParts.join('\n').trim();
    if (replyText.length > 0) {
      const ev = {
        kind: 'reply',
        session,
        at: group.at,
        id: makeEventId('claude', sessionKey, 'reply', hashShort(group.responseKey)),
        source: 'claude',
        text: replyText,
      };
      if (group.model) ev.model = group.model;
      emit(ev);
    }

    if (group.usage && hasAnyUsage(group.usage)) {
      emit({
        kind: 'usage',
        session,
        at: group.at,
        id: makeEventId('claude', sessionKey, 'usage', hashShort(group.responseKey)),
        source: 'claude',
        model: group.model || 'unknown',
        input: group.usage.input,
        cache: group.usage.cache,
        write: group.usage.write,
        output: group.usage.output,
        think: group.usage.think,
      });
    }

    for (const [toolId, editInfo] of group.edits.entries()) {
      const editAt = editInfo.at ?? group.at;
      if (editAt === null) continue;
      const ev = {
        kind: 'edit',
        session,
        at: editAt,
        id: makeEventId('claude', sessionKey, 'edit', hashShort(toolId)),
        source: 'claude',
      };
      if (editInfo.project) ev.project = editInfo.project;
      emit(ev);
    }
  }
}

async function collectClaude(root, emit, stats) {
  const claudeRoot = path.join(root, '.claude');
  if (!(await safeDirExists(claudeRoot))) return;

  const files = await walkFiles(path.join(claudeRoot, 'projects'), {
    maxDepth: 3,
    matchFile: (name) => /\.jsonl(?:\.(?:gz|zst))?$/.test(name),
    stats,
  });

  for (const filePath of files) {
    const content = await readTextFile(filePath, stats);
    if (content === null) continue;
    stats.files += 1;
    const records = parseJsonLines(content, stats);
    collectClaudeRecords(records, filePath, emit);
  }
}

function collectPiRecords(records, filePath, emit) {
  let rawSessionId = null;
  let project = null;
  let currentModel = null;

  for (const rec of records) {
    if (rec.type === 'session') {
      if (typeof rec.id === 'string' && rec.id.length > 0) rawSessionId = rec.id;
      project = normalizeProject(rec.cwd) || project;
      break;
    }
  }
  const sessionKey = rawSessionId || fallbackSessionFromPath(filePath);
  const session = `pi:${sessionKey}`;
  const seenIds = new Set();

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (rec.type === 'model_change') {
      currentModel = normalizeModel(rec.modelId ?? rec.model) || currentModel;
      continue;
    }
    if (rec.type !== 'message') continue;
    const msg = rec.message && typeof rec.message === 'object' ? rec.message : null;
    if (!msg) continue;

    const at = parseTimestamp(rec.timestamp ?? msg.timestamp);
    if (at === null) continue;
    const entryKey =
      (typeof rec.id === 'string' && rec.id.length > 0 && rec.id) ||
      `${msg.role}:${at}:${i}`;

    if (msg.role === 'user') {
      const text = extractUserText(msg.content);
      if (!text) continue;
      const id = makeEventId('pi', sessionKey, 'prompt', hashShort(entryKey));
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const ev = { kind: 'prompt', session, at, id, source: 'pi', text };
      if (project) ev.project = project;
      emit(ev);
      continue;
    }

    if (msg.role === 'assistant') {
      const model = normalizeModel(msg.model) || currentModel;
      const text = extractAssistantText(msg.content);
      if (text) {
        const id = makeEventId('pi', sessionKey, 'reply', hashShort(entryKey));
        if (!seenIds.has(id)) {
          seenIds.add(id);
          const ev = { kind: 'reply', session, at, id, source: 'pi', text };
          if (model) ev.model = model;
          emit(ev);
        }
      }

      if (msg.usage && typeof msg.usage === 'object') {
        const u = msg.usage;
        const input = toNonNegInt(u.input ?? u.input_tokens);
        const cache = toNonNegInt(u.cacheRead ?? u.cache_read_input_tokens ?? u.cached_input_tokens);
        const write = toNonNegInt(u.cacheWrite ?? u.cache_creation_input_tokens);
        const think = toNonNegInt(u.reasoning ?? u.thinking ?? u.thinking_tokens ?? u.reasoning_output_tokens);
        const rawOutput = toNonNegInt(u.output ?? u.output_tokens);
        const output = Math.max(rawOutput, think);
        const usageObj = { input, cache, write, output, think };
        if (hasAnyUsage(usageObj)) {
          const id = makeEventId('pi', sessionKey, 'usage', hashShort(entryKey));
          if (!seenIds.has(id)) {
            seenIds.add(id);
            emit({
              kind: 'usage',
              session,
              at,
              id,
              source: 'pi',
              model: model || 'unknown',
              ...usageObj,
            });
          }
        }
      }

      if (Array.isArray(msg.content)) {
        let editIdx = 0;
        for (const block of msg.content) {
          if (!block || typeof block !== 'object') continue;
          if (
            (block.type === 'toolCall' || block.type === 'tool_use' || block.type === 'tool_call') &&
            isEditToolName(block.name)
          ) {
            const toolKey =
              (typeof block.id === 'string' && block.id.length > 0 && block.id) ||
              `${entryKey}:edit:${editIdx}`;
            editIdx += 1;
            const id = makeEventId('pi', sessionKey, 'edit', hashShort(toolKey));
            if (seenIds.has(id)) continue;
            seenIds.add(id);
            const ev = { kind: 'edit', session, at, id, source: 'pi' };
            if (project) ev.project = project;
            emit(ev);
          }
        }
      }
    }
  }
}

async function collectPi(root, emit, stats) {
  const piRoot = path.join(root, '.pi');
  if (!(await safeDirExists(piRoot))) return;

  const agentDir = path.join(piRoot, 'agent');
  if (!(await safeSubdirNoSymlink(agentDir, stats))) return;

  const files = await walkFiles(path.join(agentDir, 'sessions'), {
    maxDepth: 2,
    matchFile: (name) => /\.jsonl(?:\.(?:gz|zst))?$/.test(name),
    stats,
  });

  for (const filePath of files) {
    const content = await readTextFile(filePath, stats);
    if (content === null) continue;
    stats.files += 1;
    const records = parseJsonLines(content, stats);
    collectPiRecords(records, filePath, emit);
  }
}

function collectGeminiSession(data, filePath, emit) {
  if (!data || typeof data !== 'object') return;
  const messages = Array.isArray(data) ? data : Array.isArray(data.messages) ? data.messages : null;
  if (!messages) return;

  const rawSessionId =
    (typeof data.sessionId === 'string' && data.sessionId.length > 0 && data.sessionId) ||
    fallbackSessionFromPath(filePath);
  const session = `gemini:${rawSessionId}`;
  const project = normalizeProject(data.cwd ?? data.projectPath);
  const fallbackAt = parseTimestamp(data.startTime ?? data.lastUpdated);

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    if (!msg || typeof msg !== 'object') continue;
    const at = parseTimestamp(msg.timestamp ?? msg.createdAt) ?? fallbackAt;
    if (at === null) continue;
    const msgKey = (typeof msg.id === 'string' && msg.id.length > 0 && msg.id) || `msg:${i}:${at}`;
    const role = msg.type || msg.role;

    if (role === 'user') {
      const text = extractUserText(msg.content);
      if (!text) continue;
      const ev = {
        kind: 'prompt',
        session,
        at,
        id: makeEventId('gemini', rawSessionId, 'prompt', hashShort(msgKey)),
        source: 'gemini',
        text,
      };
      if (project) ev.project = project;
      emit(ev);
      continue;
    }

    if (role === 'gemini' || role === 'assistant' || role === 'model') {
      const model = normalizeModel(msg.model);
      const text = extractAssistantText(msg.content);
      if (text) {
        const ev = {
          kind: 'reply',
          session,
          at,
          id: makeEventId('gemini', rawSessionId, 'reply', hashShort(msgKey)),
          source: 'gemini',
          text,
        };
        if (model) ev.model = model;
        emit(ev);
      }

      const tok = msg.tokens && typeof msg.tokens === 'object' ? msg.tokens : null;
      if (tok) {
        const rawInput = toNonNegInt(tok.input ?? tok.promptTokenCount);
        const cache = toNonNegInt(tok.cached ?? tok.cachedContentTokenCount);
        const think = toNonNegInt(tok.thoughts ?? tok.thoughtsTokenCount);
        const rawOutput = toNonNegInt(tok.output ?? tok.candidatesTokenCount);
        const input = Math.max(0, rawInput - cache);
        const output = rawOutput + think;
        const usageObj = { input, cache, write: 0, output, think };
        if (hasAnyUsage(usageObj)) {
          emit({
            kind: 'usage',
            session,
            at,
            id: makeEventId('gemini', rawSessionId, 'usage', hashShort(msgKey)),
            source: 'gemini',
            model: model || 'unknown',
            ...usageObj,
          });
        }
      }

      if (Array.isArray(msg.toolCalls)) {
        for (let t = 0; t < msg.toolCalls.length; t += 1) {
          const tc = msg.toolCalls[t];
          if (!tc || typeof tc !== 'object') continue;
          if (!isEditToolName(tc.name)) continue;
          const tcAt = parseTimestamp(tc.timestamp) ?? at;
          const tcKey = (typeof tc.id === 'string' && tc.id.length > 0 && tc.id) || `${msgKey}:tc:${t}`;
          const ev = {
            kind: 'edit',
            session,
            at: tcAt,
            id: makeEventId('gemini', rawSessionId, 'edit', hashShort(tcKey)),
            source: 'gemini',
          };
          if (project) ev.project = project;
          emit(ev);
        }
      }
    }
  }
}

async function collectGemini(root, emit, stats) {
  const geminiRoot = path.join(root, '.gemini');
  if (!(await safeDirExists(geminiRoot))) return;

  const files = await walkFiles(path.join(geminiRoot, 'tmp'), {
    maxDepth: 3,
    matchFile: (name, fullPath) =>
      name.endsWith('.json') && path.basename(path.dirname(fullPath)) === 'chats',
    stats,
  });

  for (const filePath of files) {
    const content = await readTextFile(filePath, stats);
    if (content === null) continue;
    stats.files += 1;
    try {
      const parsed = JSON.parse(content);
      collectGeminiSession(parsed, filePath, emit);
    } catch {
      stats.malformed += 1;
    }
  }
}

function emitCursorMessage(msg, idx, sessionKey, session, project, fallbackAt, emit) {
  if (!msg || typeof msg !== 'object') return;
  const role = msg.role || (msg.type === 1 ? 'user' : msg.type === 2 ? 'assistant' : msg.type);
  const at = parseTimestamp(msg.timestamp ?? msg.createdAt ?? msg.at) ?? fallbackAt;
  if (at === null) return;
  const msgKey =
    (typeof msg.id === 'string' && msg.id.length > 0 && msg.id) ||
    (typeof msg.bubbleId === 'string' && msg.bubbleId.length > 0 && msg.bubbleId) ||
    `m:${idx}:${at}`;

  const content = msg.message?.content ?? msg.content ?? msg.text;

  if (role === 'user') {
    const text = extractUserText(content);
    if (!text) return;
    const ev = {
      kind: 'prompt',
      session,
      at,
      id: makeEventId('cursor', sessionKey, 'prompt', hashShort(msgKey)),
      source: 'cursor',
      text,
    };
    if (project) ev.project = project;
    emit(ev);
    return;
  }

  if (role === 'assistant') {
    const model = normalizeModel(msg.model ?? msg.message?.model);
    const text = extractAssistantText(content);
    if (text) {
      const ev = {
        kind: 'reply',
        session,
        at,
        id: makeEventId('cursor', sessionKey, 'reply', hashShort(msgKey)),
        source: 'cursor',
        text,
      };
      if (model) ev.model = model;
      emit(ev);
    }

    const u = msg.usage ?? msg.message?.usage ?? msg.tokenCount;
    if (u && typeof u === 'object') {
      const rawInput = toNonNegInt(u.input ?? u.input_tokens ?? u.inputTokens);
      const cache = toNonNegInt(u.cache ?? u.cacheRead ?? u.cache_read_input_tokens ?? u.cached_input_tokens);
      const input =
        u.cached_input_tokens !== undefined && u.cache_read_input_tokens === undefined && u.cache === undefined
          ? Math.max(0, rawInput - cache)
          : rawInput;
      const write = toNonNegInt(u.write ?? u.cacheWrite ?? u.cache_creation_input_tokens);
      const think = toNonNegInt(u.think ?? u.reasoning ?? u.reasoning_output_tokens ?? u.thinking_tokens);
      const rawOutput = toNonNegInt(u.output ?? u.output_tokens ?? u.outputTokens);
      const output = Math.max(rawOutput, think);
      const usageObj = { input, cache, write, output, think };
      if (hasAnyUsage(usageObj)) {
        emit({
          kind: 'usage',
          session,
          at,
          id: makeEventId('cursor', sessionKey, 'usage', hashShort(msgKey)),
          source: 'cursor',
          model: model || 'unknown',
          ...usageObj,
        });
      }
    }

    const toolCalls = Array.isArray(msg.toolCalls)
      ? msg.toolCalls
      : Array.isArray(content)
        ? content.filter((b) => b && typeof b === 'object' && (b.type === 'tool_use' || b.type === 'tool_call'))
        : [];
    for (let t = 0; t < toolCalls.length; t += 1) {
      const tc = toolCalls[t];
      if (!isEditToolName(tc.name)) continue;
      const tcKey = (typeof tc.id === 'string' && tc.id.length > 0 && tc.id) || `${msgKey}:edit:${t}`;
      const ev = {
        kind: 'edit',
        session,
        at,
        id: makeEventId('cursor', sessionKey, 'edit', hashShort(tcKey)),
        source: 'cursor',
      };
      if (project) ev.project = project;
      emit(ev);
    }
  }
}

async function collectCursor(root, emit, stats) {
  const cursorRoot = path.join(root, '.cursor');
  if (!(await safeDirExists(cursorRoot))) return;

  const exportFiles = await walkFiles(path.join(cursorRoot, 'exports'), {
    maxDepth: 2,
    matchFile: (name) => name.endsWith('.json') || name.endsWith('.jsonl'),
    stats,
  });
  const transcriptFiles = await walkFiles(path.join(cursorRoot, 'agent-transcripts'), {
    maxDepth: 2,
    matchFile: (name) => name.endsWith('.json') || name.endsWith('.jsonl'),
    stats,
  });
  const projectTranscriptFiles = await walkFiles(path.join(cursorRoot, 'projects'), {
    maxDepth: 3,
    matchFile: (name, fullPath) => {
      if (!name.endsWith('.json') && !name.endsWith('.jsonl')) return false;
      const rel = path.relative(path.join(cursorRoot, 'projects'), fullPath);
      return rel.split(path.sep).includes('agent-transcripts');
    },
    stats,
  });

  for (const filePath of [...exportFiles, ...transcriptFiles, ...projectTranscriptFiles]) {
    const content = await readTextFile(filePath, stats);
    if (content === null) continue;
    stats.files += 1;

    if (filePath.endsWith('.jsonl')) {
      const records = parseJsonLines(content, stats);
      const sessionKey = fallbackSessionFromPath(filePath);
      const session = `cursor:${sessionKey}`;
      let project = null;
      for (const rec of records) {
        project = normalizeProject(rec.cwd ?? rec.workspace) || project;
      }
      for (let i = 0; i < records.length; i += 1) {
        emitCursorMessage(records[i], i, sessionKey, session, project, null, emit);
      }
      continue;
    }

    try {
      const data = JSON.parse(content);
      if (!data || typeof data !== 'object') {
        stats.malformed += 1;
        continue;
      }
      const messages = Array.isArray(data)
        ? data
        : Array.isArray(data.messages)
          ? data.messages
          : Array.isArray(data.conversation)
            ? data.conversation
            : Array.isArray(data.bubbles)
              ? data.bubbles
              : null;
      if (!messages) continue;
      const sessionKey =
        (typeof data.sessionId === 'string' && data.sessionId.length > 0 && data.sessionId) ||
        (typeof data.composerId === 'string' && data.composerId.length > 0 && data.composerId) ||
        (typeof data.id === 'string' && data.id.length > 0 && data.id) ||
        fallbackSessionFromPath(filePath);
      const session = `cursor:${sessionKey}`;
      const project = normalizeProject(data.cwd ?? data.workspace ?? data.projectPath);
      const fallbackAt = parseTimestamp(data.createdAt ?? data.timestamp);
      for (let i = 0; i < messages.length; i += 1) {
        emitCursorMessage(messages[i], i, sessionKey, session, project, fallbackAt, emit);
      }
    } catch {
      stats.malformed += 1;
    }
  }
}

function emitOpenCodeMessage(msg, parts, sessionKey, project, emit) {
  if (!msg || typeof msg !== 'object') return;
  const session = `opencode:${sessionKey}`;
  const at = parseTimestamp(msg.time?.completed ?? msg.time?.created ?? msg.timestamp);
  if (at === null) return;
  const msgKey = (typeof msg.id === 'string' && msg.id.length > 0 && msg.id) || hashShort(at, msg.role);

  if (msg.role === 'user') {
    const textChunks = [];
    for (const part of parts) {
      if (!part || typeof part !== 'object') continue;
      if (part.synthetic === true || part.ignored === true) continue;
      if (part.type === 'text' && typeof part.text === 'string') {
        const cleaned = stripSystemTags(part.text);
        if (!isSystemContext(cleaned)) textChunks.push(cleaned);
      }
    }
    const text = textChunks.join('\n').trim();
    if (!text) return;
    const ev = {
      kind: 'prompt',
      session,
      at,
      id: makeEventId('opencode', sessionKey, 'prompt', hashShort(msgKey)),
      source: 'opencode',
      text,
    };
    if (project) ev.project = project;
    emit(ev);
    return;
  }

  if (msg.role === 'assistant') {
    const model = normalizeModel(msg.modelID ?? msg.model);
    const textChunks = [];
    for (const part of parts) {
      if (!part || typeof part !== 'object') continue;
      if (part.type === 'text' && typeof part.text === 'string') {
        const trimmed = part.text.trim();
        if (trimmed.length > 0) textChunks.push(trimmed);
      } else if (part.type === 'tool' && isEditToolName(part.tool ?? part.name)) {
        const partAt = parseTimestamp(part.time?.end ?? part.time?.start) ?? at;
        const partKey = (typeof part.id === 'string' && part.id.length > 0 && part.id) || `${msgKey}:tool`;
        const ev = {
          kind: 'edit',
          session,
          at: partAt,
          id: makeEventId('opencode', sessionKey, 'edit', hashShort(partKey)),
          source: 'opencode',
        };
        if (project) ev.project = project;
        emit(ev);
      }
    }

    const replyText = textChunks.join('\n').trim();
    if (replyText.length > 0) {
      const ev = {
        kind: 'reply',
        session,
        at,
        id: makeEventId('opencode', sessionKey, 'reply', hashShort(msgKey)),
        source: 'opencode',
        text: replyText,
      };
      if (model) ev.model = model;
      emit(ev);
    }

    const tok = msg.tokens && typeof msg.tokens === 'object' ? msg.tokens : null;
    if (tok) {
      const input = toNonNegInt(tok.input);
      const cache = toNonNegInt(tok.cache?.read ?? tok.cacheRead);
      const write = toNonNegInt(tok.cache?.write ?? tok.cacheWrite);
      const think = toNonNegInt(tok.reasoning ?? tok.thinking);
      const rawOutput = toNonNegInt(tok.output);
      const output = rawOutput + think;
      const usageObj = { input, cache, write, output, think };
      if (hasAnyUsage(usageObj)) {
        emit({
          kind: 'usage',
          session,
          at,
          id: makeEventId('opencode', sessionKey, 'usage', hashShort(msgKey)),
          source: 'opencode',
          model: model || 'unknown',
          ...usageObj,
        });
      }
    }
  }
}

async function collectOpenCode(root, emit, stats) {
  const openCodeRoot = path.join(root, '.local', 'share', 'opencode');
  if (!(await safeDirExists(openCodeRoot))) return;

  const storageDir = path.join(openCodeRoot, 'storage');
  if (await safeSubdirNoSymlink(storageDir, stats)) {
    const sessionProjects = new Map();
    const sessionFiles = await walkFiles(path.join(storageDir, 'session'), {
      maxDepth: 2,
      matchFile: (name) => name.endsWith('.json'),
      stats,
    });
    for (const filePath of sessionFiles) {
      const content = await readTextFile(filePath, stats);
      if (content === null) continue;
      stats.files += 1;
      try {
        const data = JSON.parse(content);
        if (data && typeof data === 'object' && typeof data.id === 'string') {
          const proj = normalizeProject(data.directory ?? data.cwd);
          if (proj) sessionProjects.set(data.id, proj);
        }
      } catch {
        stats.malformed += 1;
      }
    }

    const partsByMessage = new Map();
    const partFiles = await walkFiles(path.join(storageDir, 'part'), {
      maxDepth: 2,
      matchFile: (name) => name.endsWith('.json'),
      stats,
    });
    for (const filePath of partFiles) {
      const content = await readTextFile(filePath, stats);
      if (content === null) continue;
      stats.files += 1;
      try {
        const part = JSON.parse(content);
        if (part && typeof part === 'object' && typeof part.messageID === 'string') {
          let list = partsByMessage.get(part.messageID);
          if (!list) {
            list = [];
            partsByMessage.set(part.messageID, list);
          }
          list.push(part);
        }
      } catch {
        stats.malformed += 1;
      }
    }

    const messageFiles = await walkFiles(path.join(storageDir, 'message'), {
      maxDepth: 2,
      matchFile: (name) => name.endsWith('.json'),
      stats,
    });
    for (const filePath of messageFiles) {
      const content = await readTextFile(filePath, stats);
      if (content === null) continue;
      stats.files += 1;
      try {
        const msg = JSON.parse(content);
        if (!msg || typeof msg !== 'object') {
          stats.malformed += 1;
          continue;
        }
        const sessionKey =
          (typeof msg.sessionID === 'string' && msg.sessionID.length > 0 && msg.sessionID) ||
          path.basename(path.dirname(filePath));
        const project = sessionProjects.get(sessionKey) || normalizeProject(msg.path?.cwd);
        const parts = (typeof msg.id === 'string' && partsByMessage.get(msg.id)) || [];
        emitOpenCodeMessage(msg, parts, sessionKey, project, emit);
      } catch {
        stats.malformed += 1;
      }
    }
  }

  const exportFiles = await walkFiles(path.join(openCodeRoot, 'exports'), {
    maxDepth: 2,
    matchFile: (name) => name.endsWith('.json'),
    stats,
  });
  for (const filePath of exportFiles) {
    const content = await readTextFile(filePath, stats);
    if (content === null) continue;
    stats.files += 1;
    try {
      const data = JSON.parse(content);
      if (!data || typeof data !== 'object' || !Array.isArray(data.messages)) continue;
      const sessionKey =
        (typeof data.info?.id === 'string' && data.info.id.length > 0 && data.info.id) ||
        fallbackSessionFromPath(filePath);
      const project = normalizeProject(data.info?.directory ?? data.info?.cwd);
      for (const item of data.messages) {
        if (!item || typeof item !== 'object') continue;
        const msg = item.info && typeof item.info === 'object' ? item.info : item;
        const parts = Array.isArray(item.parts) ? item.parts : [];
        emitOpenCodeMessage(msg, parts, sessionKey, project, emit);
      }
    } catch {
      stats.malformed += 1;
    }
  }
}

const ANTIGRAVITY_APP_DIRS = ['antigravity', 'antigravity-cli', 'antigravity-ide', 'antigravity-acp'];
const ANTIGRAVITY_LOG_CANDIDATES = [
  'transcript_full.jsonl',
  'transcript_full.jsonl.gz',
  'transcript_full.jsonl.zst',
  'transcript.jsonl',
  'transcript.jsonl.gz',
  'transcript.jsonl.zst',
];

function normalizeAntigravityModel(value) {
  const model = normalizeModel(value);
  if (!model) return null;
  const cleaned = model
    .replace(/-(?:tiered-)?(?:minimal|low|medium|high|xhigh)$/i, '')
    .replace(/(?<!-extended)-thinking$/i, '');
  return cleaned.length > 0 ? cleaned : null;
}

function extractAntigravityUserText(content) {
  if (typeof content !== 'string') return extractUserText(content);
  let text = content
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/g, '');

  const upperReq = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
  if (upperReq) {
    text = upperReq[1];
  } else {
    text = text.replace(/^\s*<USER_REQUEST>\s*/, '');
  }

  const lowerReq = text.match(/<user_request>([\s\S]*?)<\/user_request>/);
  if (lowerReq) {
    text = lowerReq[1];
  } else if (text.includes('<t3_code_instructions>')) {
    return null;
  }

  text = text
    .replace(/<t3_code_instructions>[\s\S]*?<\/t3_code_instructions>/g, '')
    .replace(/<runtime_info>[\s\S]*?<\/runtime_info>/g, '');

  return extractUserText(text);
}

function collectAntigravityRecords(records, sessionKey, emit) {
  const session = `antigravity:${sessionKey}`;
  let currentModel = null;
  const seenIds = new Set();

  function emitUsage(rec, stepKey, at, model) {
    const input = toNonNegInt(rec.input_tokens);
    const cache = toNonNegInt(rec.cache_read_tokens);
    const write = toNonNegInt(rec.cache_write_tokens ?? rec.cache_creation_tokens);
    const think = toNonNegInt(rec.thinking_tokens ?? rec.reasoning_tokens);
    const output = Math.max(toNonNegInt(rec.output_tokens), think);
    const usageObj = { input, cache, write, output, think };
    if (!hasAnyUsage(usageObj)) return;
    const id = makeEventId('antigravity', sessionKey, 'usage', hashShort(stepKey));
    if (seenIds.has(id)) return;
    seenIds.add(id);
    emit({
      kind: 'usage',
      session,
      at,
      id,
      source: 'antigravity',
      model: model || currentModel || 'unknown',
      ...usageObj,
    });
  }

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (!rec || typeof rec !== 'object') continue;
    const at = parseTimestamp(rec.created_at ?? rec.timestamp);
    if (at === null) continue;
    const stepKey =
      Number.isInteger(rec.step_index) && rec.step_index >= 0
        ? `step:${rec.step_index}`
        : `idx:${i}:${at}`;

    if (rec.type === 'USER_INPUT') {
      if (
        typeof rec.source === 'string' &&
        rec.source.length > 0 &&
        rec.source !== 'USER_EXPLICIT' &&
        rec.source !== 'USER'
      ) {
        continue;
      }
      const text = extractAntigravityUserText(rec.content);
      if (!text) continue;
      const id = makeEventId('antigravity', sessionKey, 'prompt', hashShort(stepKey));
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      emit({ kind: 'prompt', session, at, id, source: 'antigravity', text });
      continue;
    }

    if (rec.type === 'PLANNER_RESPONSE') {
      const model = normalizeAntigravityModel(rec.model);
      currentModel = model || currentModel;

      const text = extractAssistantText(rec.content);
      if (text) {
        const id = makeEventId('antigravity', sessionKey, 'reply', hashShort(stepKey));
        if (!seenIds.has(id)) {
          seenIds.add(id);
          emit({
            kind: 'reply',
            session,
            at,
            id,
            source: 'antigravity',
            text,
            ...(model ? { model } : {}),
          });
        }
      }

      emitUsage(rec, stepKey, at, model);

      if (Array.isArray(rec.tool_calls)) {
        for (let t = 0; t < rec.tool_calls.length; t += 1) {
          const tc = rec.tool_calls[t];
          if (!tc || typeof tc !== 'object' || !isEditToolName(tc.name)) continue;
          const tcKey =
            (typeof tc.id === 'string' && tc.id.length > 0 && tc.id) ||
            `${stepKey}:edit:${t}`;
          const id = makeEventId('antigravity', sessionKey, 'edit', hashShort(tcKey));
          if (seenIds.has(id)) continue;
          seenIds.add(id);
          emit({ kind: 'edit', session, at, id, source: 'antigravity' });
        }
      }
      continue;
    }

    if (rec.type === 'CHECKPOINT') {
      emitUsage(rec, stepKey, at, normalizeAntigravityModel(rec.model));
    }
  }
}

async function collectAntigravity(root, emit, stats) {
  const geminiRoot = path.join(root, '.gemini');
  if (!(await safeDirExists(geminiRoot))) return;

  for (const appDirName of ANTIGRAVITY_APP_DIRS) {
    const appDir = path.join(geminiRoot, appDirName);
    if (!(await safeSubdirNoSymlink(appDir, stats))) continue;

    const brainDir = path.join(appDir, 'brain');
    if (!(await safeSubdirNoSymlink(brainDir, stats))) continue;

    let convEntries;
    try {
      convEntries = await readdir(brainDir, { withFileTypes: true });
    } catch {
      stats.skipped += 1;
      continue;
    }
    convEntries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of convEntries) {
      const convDir = path.join(brainDir, entry.name);
      if (!(await safeSubdirNoSymlink(convDir, stats))) continue;

      const sysGenDir = path.join(convDir, '.system_generated');
      if (!(await safeSubdirNoSymlink(sysGenDir, stats))) continue;

      const logsDir = path.join(sysGenDir, 'logs');
      if (!(await safeSubdirNoSymlink(logsDir, stats))) continue;

      let logEntries;
      try {
        logEntries = await readdir(logsDir, { withFileTypes: true });
      } catch {
        stats.skipped += 1;
        continue;
      }
      const present = new Set(logEntries.map((e) => e.name));

      for (const candidate of ANTIGRAVITY_LOG_CANDIDATES) {
        if (!present.has(candidate)) continue;
        const filePath = path.join(logsDir, candidate);
        const content = await readTextFile(filePath, stats);
        if (content === null) continue;
        stats.files += 1;
        const records = parseJsonLines(content, stats);
        collectAntigravityRecords(records, entry.name, emit);
        break;
      }
    }
  }
}

const COLLECTORS = {
  codex: collectCodex,
  claude: collectClaude,
  pi: collectPi,
  gemini: collectGemini,
  cursor: collectCursor,
  opencode: collectOpenCode,
  antigravity: collectAntigravity,
};

export async function collect({ home, roots = [], sources, emit } = {}) {
  const stats = { files: 0, skipped: 0, malformed: 0 };
  if (typeof emit !== 'function') {
    throw new TypeError('collect requires an emit function');
  }

  const activeSources =
    sources === undefined || sources === null
      ? ALL_SOURCES
      : Array.isArray(sources)
        ? [...new Set(sources.filter((s) => ALLOWED_SOURCE_SET.has(s)))]
        : [];

  const candidateRoots = [];
  if (typeof home === 'string' && path.isAbsolute(home)) {
    candidateRoots.push(path.resolve(home));
  }
  if (Array.isArray(roots)) {
    for (const r of roots) {
      if (typeof r === 'string' && path.isAbsolute(r)) {
        candidateRoots.push(path.resolve(r));
      }
    }
  }
  const uniqueRoots = [...new Set(candidateRoots)];

  for (const root of uniqueRoots) {
    for (const source of activeSources) {
      await COLLECTORS[source](root, emit, stats);
    }
  }

  return stats;
}
