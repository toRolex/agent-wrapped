import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { collect } from '../scripts/read.mjs';

async function withTempDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'agent-wrapped-read-test-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function writeJsonl(filePath, lines) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const body = lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n';
  await writeFile(filePath, body, 'utf8');
}

async function writeJson(filePath, obj) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8');
}

function assertEventInvariants(events) {
  for (const ev of events) {
    assert.ok(typeof ev.kind === 'string' && ev.kind.length > 0);
    assert.ok(typeof ev.source === 'string' && ev.source.length > 0);
    assert.ok(ev.session.startsWith(`${ev.source}:`), `session must be source-prefixed: ${ev.session}`);
    assert.ok(ev.id.startsWith(`${ev.source}:`), `id must be source-prefixed: ${ev.id}`);
    assert.ok(Number.isFinite(ev.at) && ev.at > 0, `at must be finite Unix ms: ${ev.at}`);
    if (ev.kind === 'usage') {
      assert.ok(typeof ev.model === 'string' && ev.model.length > 0);
      for (const field of ['input', 'cache', 'write', 'output', 'think']) {
        assert.ok(Number.isFinite(ev[field]) && ev[field] >= 0, `${field} must be finite nonnegative`);
      }
      assert.ok(ev.output >= ev.think, 'output must include think');
    }
    if (ev.kind === 'span') {
      assert.equal(ev.source, 'codex');
      assert.ok(Number.isFinite(ev.start) && ev.start <= ev.at);
    }
  }
}

test('codex legacy token_count deltas, deduped prompts/replies, spans, edits, and stable archive ids', async () => {
  await withTempDir(async (tmp) => {
    const home = path.join(tmp, 'home');
    const backup = path.join(tmp, 'backup');
    const lines = [
      {
        timestamp: '2026-05-01T10:00:00.000Z',
        type: 'session_meta',
        payload: { id: 'codex-sess-1', cwd: '/proj/demo' },
      },
      {
        timestamp: '2026-05-01T10:00:00.100Z',
        type: 'turn_context',
        payload: { cwd: '/proj/demo', model: 'gpt-5.2-codex' },
      },
      {
        timestamp: '2026-05-01T10:00:00.200Z',
        type: 'response_item',
        payload: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: '<environment_context><cwd>/proj/demo</cwd></environment_context>' }],
        },
      },
      {
        timestamp: '2026-05-01T10:00:01.000Z',
        type: 'event_msg',
        payload: { type: 'task_started', turn_id: 'turn-1' },
      },
      {
        timestamp: '2026-05-01T10:00:01.100Z',
        type: 'event_msg',
        payload: { type: 'user_message', message: 'Fix the parser bug' },
      },
      {
        timestamp: '2026-05-01T10:00:01.200Z',
        type: 'response_item',
        payload: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: 'Fix the parser bug' }],
        },
      },
      {
        timestamp: '2026-05-01T10:00:02.000Z',
        type: 'event_msg',
        payload: { type: 'agent_reasoning', text: 'PRIVATE_REASONING_DO_NOT_LEAK' },
      },
      {
        timestamp: '2026-05-01T10:00:02.500Z',
        type: 'response_item',
        payload: { type: 'function_call', name: 'apply_patch', call_id: 'call_edit_1', arguments: '{}' },
      },
      {
        timestamp: '2026-05-01T10:00:02.600Z',
        type: 'response_item',
        payload: { type: 'function_call_output', call_id: 'call_edit_1', output: 'ok' },
      },
      {
        timestamp: '2026-05-01T10:00:03.000Z',
        type: 'event_msg',
        payload: { type: 'token_count', info: null },
      },
      {
        timestamp: '2026-05-01T10:00:03.100Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: {
              input_tokens: 1000,
              cached_input_tokens: 200,
              output_tokens: 150,
              reasoning_output_tokens: 50,
            },
            last_token_usage: {
              input_tokens: 1000,
              cached_input_tokens: 200,
              output_tokens: 150,
              reasoning_output_tokens: 50,
            },
          },
        },
      },
      {
        timestamp: '2026-05-01T10:00:03.200Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: {
              input_tokens: 1000,
              cached_input_tokens: 200,
              output_tokens: 150,
              reasoning_output_tokens: 50,
            },
            last_token_usage: {
              input_tokens: 1000,
              cached_input_tokens: 200,
              output_tokens: 150,
              reasoning_output_tokens: 50,
            },
          },
        },
      },
      {
        timestamp: '2026-05-01T10:00:04.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: {
              input_tokens: 2600,
              cached_input_tokens: 1200,
              output_tokens: 350,
              reasoning_output_tokens: 110,
            },
            last_token_usage: {
              input_tokens: 1600,
              cached_input_tokens: 1000,
              output_tokens: 200,
              reasoning_output_tokens: 60,
            },
          },
        },
      },
      {
        timestamp: '2026-05-01T10:00:04.500Z',
        type: 'event_msg',
        payload: { type: 'agent_message', message: 'Patched the parser.' },
      },
      {
        timestamp: '2026-05-01T10:00:04.600Z',
        type: 'response_item',
        payload: {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: 'Patched the parser.' }],
        },
      },
      {
        timestamp: '2026-05-01T10:00:05.000Z',
        type: 'event_msg',
        payload: { type: 'task_complete', turn_id: 'turn-1' },
      },
      {
        timestamp: '2026-05-01T10:00:10.000Z',
        type: 'event_msg',
        payload: { type: 'task_started', turn_id: 'turn-2' },
      },
      {
        timestamp: '2026-05-01T10:00:12.000Z',
        type: 'event_msg',
        payload: { type: 'turn_aborted', turn_id: 'turn-2' },
      },
    ];

    const livePath = path.join(home, '.codex/sessions/2026/05/01/rollout-2026-05-01-codex-sess-1.jsonl');
    const archivePath = path.join(backup, '.codex/archived_sessions/rollout-2026-05-01-codex-sess-1.jsonl');
    await writeJsonl(livePath, lines);
    await writeJsonl(archivePath, lines);

    const liveEvents = [];
    const liveStats = await collect({ home, roots: [], sources: ['codex'], emit: (e) => liveEvents.push(e) });
    assert.deepEqual(liveStats, { files: 1, skipped: 0, malformed: 0 });
    assertEventInvariants(liveEvents);

    const prompts = liveEvents.filter((e) => e.kind === 'prompt');
    assert.equal(prompts.length, 1);
    assert.equal(prompts[0].text, 'Fix the parser bug');
    assert.equal(prompts[0].project, '/proj/demo');

    const replies = liveEvents.filter((e) => e.kind === 'reply');
    assert.equal(replies.length, 1);
    assert.equal(replies[0].text, 'Patched the parser.');
    assert.equal(replies[0].model, 'gpt-5.2-codex');
    assert.ok(!replies[0].text.includes('PRIVATE_REASONING'));

    const usages = liveEvents.filter((e) => e.kind === 'usage');
    assert.equal(usages.length, 2);
    assert.deepEqual(
      usages.map(({ input, cache, write, output, think }) => ({ input, cache, write, output, think })),
      [
        { input: 800, cache: 200, write: 0, output: 150, think: 50 },
        { input: 600, cache: 1000, write: 0, output: 200, think: 60 },
      ]
    );

    const spans = liveEvents.filter((e) => e.kind === 'span');
    assert.equal(spans.length, 1);
    assert.equal(spans[0].start, Date.parse('2026-05-01T10:00:01.000Z'));
    assert.equal(spans[0].at, Date.parse('2026-05-01T10:00:05.000Z'));

    const edits = liveEvents.filter((e) => e.kind === 'edit');
    assert.equal(edits.length, 1);
    assert.equal(edits[0].project, '/proj/demo');

    const archiveEvents = [];
    await collect({ home: backup, roots: [], sources: ['codex'], emit: (e) => archiveEvents.push(e) });
    assert.deepEqual(
      archiveEvents.map((e) => e.id),
      liveEvents.map((e) => e.id),
      'event ids must be identical across live and archived copies'
    );
  });
});

test('codex modern token_usage_record suppresses legacy token_count double counting', async () => {
  await withTempDir(async (tmp) => {
    const home = path.join(tmp, 'home');
    const filePath = path.join(home, '.codex/sessions/2026/05/02/rollout-modern.jsonl');
    await writeJsonl(filePath, [
      { timestamp: '2026-05-02T08:00:00.000Z', type: 'session_meta', payload: { id: 'modern-1', model: 'gpt-5.3' } },
      {
        timestamp: '2026-05-02T08:00:01.000Z',
        type: 'token_usage_record',
        payload: {
          response_id: 'resp_1',
          model: 'gpt-5.3',
          usage: { input_tokens: 500, cached_input_tokens: 100, output_tokens: 80, reasoning_output_tokens: 20 },
        },
      },
      {
        timestamp: '2026-05-02T08:00:01.100Z',
        type: 'token_usage_record',
        payload: {
          response_id: 'resp_1',
          model: 'gpt-5.3',
          usage: { input_tokens: 500, cached_input_tokens: 100, output_tokens: 80, reasoning_output_tokens: 20 },
        },
      },
      {
        timestamp: '2026-05-02T08:00:01.200Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 500, cached_input_tokens: 100, output_tokens: 80, reasoning_output_tokens: 20 },
          },
        },
      },
    ]);

    const events = [];
    await collect({ home, roots: [], sources: ['codex'], emit: (e) => events.push(e) });
    assertEventInvariants(events);
    const usages = events.filter((e) => e.kind === 'usage');
    assert.equal(usages.length, 1);
    assert.equal(usages[0].input, 400);
    assert.equal(usages[0].cache, 100);
    assert.equal(usages[0].output, 80);
    assert.equal(usages[0].think, 20);
  });
});

test('claude deduplicates streamed assistant chunks, skips tool_result/meta/thinking, captures edits', async () => {
  await withTempDir(async (tmp) => {
    const home = path.join(tmp, 'home');
    const filePath = path.join(home, '.claude/projects/-proj-app/sess-c1.jsonl');
    await writeJsonl(filePath, [
      {
        type: 'user',
        sessionId: 'c-sess-1',
        uuid: 'u-meta',
        isMeta: true,
        timestamp: '2026-06-01T12:00:00.000Z',
        cwd: '/proj/app',
        message: { role: 'user', content: 'Meta system prompt' },
      },
      {
        type: 'user',
        sessionId: 'c-sess-1',
        uuid: 'u-real',
        timestamp: '2026-06-01T12:00:01.000Z',
        cwd: '/proj/app',
        message: { role: 'user', content: 'Refactor the logger' },
      },
      {
        type: 'assistant',
        sessionId: 'c-sess-1',
        uuid: 'a-1',
        timestamp: '2026-06-01T12:00:02.000Z',
        cwd: '/proj/app',
        message: {
          id: 'msg_01stream',
          model: 'claude-sonnet-4-6',
          content: [{ type: 'thinking', thinking: 'SECRET_CLAUDE_THOUGHT' }],
          usage: { input_tokens: 120, cache_read_input_tokens: 800, cache_creation_input_tokens: 50, output_tokens: 12 },
        },
      },
      {
        type: 'assistant',
        sessionId: 'c-sess-1',
        uuid: 'a-2',
        timestamp: '2026-06-01T12:00:03.000Z',
        cwd: '/proj/app',
        message: {
          id: 'msg_01stream',
          model: 'claude-sonnet-4-6',
          content: [{ type: 'text', text: 'Updated logger.ts.' }],
          usage: { input_tokens: 120, cache_read_input_tokens: 800, cache_creation_input_tokens: 50, output_tokens: 45 },
        },
      },
      {
        type: 'assistant',
        sessionId: 'c-sess-1',
        uuid: 'a-3',
        timestamp: '2026-06-01T12:00:04.000Z',
        cwd: '/proj/app',
        message: {
          id: 'msg_01stream',
          model: 'claude-sonnet-4-6',
          content: [{ type: 'tool_use', id: 'toolu_edit_1', name: 'Edit', input: { file_path: 'logger.ts' } }],
          usage: { input_tokens: 120, cache_read_input_tokens: 800, cache_creation_input_tokens: 50, output_tokens: 90 },
        },
      },
      {
        type: 'user',
        sessionId: 'c-sess-1',
        uuid: 'u-tool-return',
        timestamp: '2026-06-01T12:00:05.000Z',
        cwd: '/proj/app',
        message: {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 'toolu_edit_1', content: 'Edit succeeded' }],
        },
      },
    ]);

    const events = [];
    const stats = await collect({ home, roots: [], sources: ['claude'], emit: (e) => events.push(e) });
    assert.deepEqual(stats, { files: 1, skipped: 0, malformed: 0 });
    assertEventInvariants(events);

    const prompts = events.filter((e) => e.kind === 'prompt');
    assert.equal(prompts.length, 1);
    assert.equal(prompts[0].text, 'Refactor the logger');
    assert.equal(prompts[0].project, '/proj/app');

    const replies = events.filter((e) => e.kind === 'reply');
    assert.equal(replies.length, 1);
    assert.equal(replies[0].text, 'Updated logger.ts.');
    assert.equal(replies[0].model, 'claude-sonnet-4-6');
    assert.ok(!replies[0].text.includes('SECRET_CLAUDE_THOUGHT'));

    const usages = events.filter((e) => e.kind === 'usage');
    assert.equal(usages.length, 1);
    assert.deepEqual(
      {
        input: usages[0].input,
        cache: usages[0].cache,
        write: usages[0].write,
        output: usages[0].output,
        think: usages[0].think,
      },
      { input: 120, cache: 800, write: 50, output: 90, think: 0 }
    );

    const edits = events.filter((e) => e.kind === 'edit');
    assert.equal(edits.length, 1);
    assert.equal(edits[0].project, '/proj/app');
  });
});

test('pi, gemini, cursor, and opencode offline formats emit normalized events', async () => {
  await withTempDir(async (tmp) => {
    const home = path.join(tmp, 'home');

    // Pi
    await writeJsonl(path.join(home, '.pi/agent/sessions/--proj-pi--/2026-07-01_pi1.jsonl'), [
      { type: 'session', id: 'pi-sess-1', timestamp: '2026-07-01T09:00:00.000Z', cwd: '/proj/pi' },
      { type: 'model_change', provider: 'anthropic', modelId: 'claude-opus-4-6', timestamp: '2026-07-01T09:00:00.500Z' },
      {
        type: 'message',
        id: 'pi-u1',
        timestamp: '2026-07-01T09:00:01.000Z',
        message: { role: 'user', content: [{ type: 'text', text: 'Write tests' }] },
      },
      {
        type: 'message',
        id: 'pi-a1',
        timestamp: '2026-07-01T09:00:03.000Z',
        message: {
          role: 'assistant',
          model: 'claude-opus-4-6',
          content: [
            { type: 'thinking', thinking: 'PI_HIDDEN_THOUGHT' },
            { type: 'text', text: 'Tests written.' },
            { type: 'toolCall', id: 'tc-pi-1', name: 'write', arguments: {} },
          ],
          usage: { input: 200, cacheRead: 1000, cacheWrite: 30, output: 140, reasoning: 40 },
        },
      },
      {
        type: 'message',
        id: 'pi-tr1',
        timestamp: '2026-07-01T09:00:04.000Z',
        message: { role: 'toolResult', content: [{ type: 'text', text: 'ok' }] },
      },
    ]);

    // Gemini CLI
    await writeJson(path.join(home, '.gemini/tmp/hash123/chats/session-2026-07-02.json'), {
      sessionId: 'gem-sess-1',
      startTime: '2026-07-02T10:00:00.000Z',
      messages: [
        { id: 'g-1', timestamp: '2026-07-02T10:00:01.000Z', type: 'user', content: 'Optimize query' },
        {
          id: 'g-2',
          timestamp: '2026-07-02T10:00:03.000Z',
          type: 'gemini',
          model: 'gemini-2.5-pro',
          thoughts: [{ subject: 'plan', description: 'GEMINI_SECRET_THOUGHT' }],
          content: 'Query optimized.',
          toolCalls: [{ id: 'g-tc-1', name: 'replace', timestamp: '2026-07-02T10:00:02.500Z' }],
          tokens: { input: 500, cached: 200, output: 80, thoughts: 30, total: 610 },
        },
      ],
    });

    // Cursor export JSON + ignored DB file
    await writeJson(path.join(home, '.cursor/exports/chat-1.json'), {
      sessionId: 'cur-sess-1',
      workspace: '/proj/cursor',
      createdAt: '2026-07-03T11:00:00.000Z',
      messages: [
        { id: 'cur-1', role: 'user', text: 'Add dark mode', timestamp: '2026-07-03T11:00:01.000Z' },
        {
          id: 'cur-2',
          role: 'assistant',
          model: 'gpt-5',
          content: [
            { type: 'thinking', text: 'CURSOR_HIDDEN_THOUGHT' },
            { type: 'text', text: 'Dark mode added.' },
          ],
          toolCalls: [{ id: 'cur-tc-1', name: 'search_replace' }],
          usage: { input_tokens: 300, cached_input_tokens: 100, output_tokens: 70, reasoning_output_tokens: 15 },
          timestamp: '2026-07-03T11:00:05.000Z',
        },
      ],
    });
    await writeFile(path.join(home, '.cursor/exports/state.vscdb'), 'NOT_JSON_BINARY_DB');

    // OpenCode offline storage
    await writeJson(path.join(home, '.local/share/opencode/storage/session/p1/oc-sess-1.json'), {
      id: 'oc-sess-1',
      directory: '/proj/opencode',
      time: { created: 1783100000000 },
    });
    await writeJson(path.join(home, '.local/share/opencode/storage/message/oc-sess-1/oc-m1.json'), {
      id: 'oc-m1',
      sessionID: 'oc-sess-1',
      role: 'user',
      time: { created: 1783100001000 },
    });
    await writeJson(path.join(home, '.local/share/opencode/storage/part/oc-m1/oc-p1.json'), {
      id: 'oc-p1',
      sessionID: 'oc-sess-1',
      messageID: 'oc-m1',
      type: 'text',
      text: 'Build CLI',
    });
    await writeJson(path.join(home, '.local/share/opencode/storage/message/oc-sess-1/oc-m2.json'), {
      id: 'oc-m2',
      sessionID: 'oc-sess-1',
      role: 'assistant',
      modelID: 'claude-sonnet-4-6',
      time: { created: 1783100002000, completed: 1783100004000 },
      tokens: { input: 150, output: 60, reasoning: 25, cache: { read: 400, write: 20 } },
    });
    await writeJson(path.join(home, '.local/share/opencode/storage/part/oc-m2/oc-p2.json'), {
      id: 'oc-p2',
      sessionID: 'oc-sess-1',
      messageID: 'oc-m2',
      type: 'reasoning',
      text: 'OC_HIDDEN_THOUGHT',
    });
    await writeJson(path.join(home, '.local/share/opencode/storage/part/oc-m2/oc-p3.json'), {
      id: 'oc-p3',
      sessionID: 'oc-sess-1',
      messageID: 'oc-m2',
      type: 'text',
      text: 'CLI built.',
    });
    await writeJson(path.join(home, '.local/share/opencode/storage/part/oc-m2/oc-p4.json'), {
      id: 'oc-p4',
      sessionID: 'oc-sess-1',
      messageID: 'oc-m2',
      type: 'tool',
      tool: 'edit',
      time: { start: 1783100003000, end: 1783100003500 },
    });

    const events = [];
    const stats = await collect({ home, roots: [], emit: (e) => events.push(e) });
    assert.equal(stats.malformed, 0);
    assertEventInvariants(events);

    for (const src of ['pi', 'gemini', 'cursor', 'opencode']) {
      const bySrc = events.filter((e) => e.source === src);
      assert.equal(bySrc.filter((e) => e.kind === 'prompt').length, 1, `${src} prompt`);
      assert.equal(bySrc.filter((e) => e.kind === 'reply').length, 1, `${src} reply`);
      assert.equal(bySrc.filter((e) => e.kind === 'usage').length, 1, `${src} usage`);
      assert.equal(bySrc.filter((e) => e.kind === 'edit').length, 1, `${src} edit`);
      assert.ok(!bySrc.find((e) => e.kind === 'reply').text.includes('THOUGHT'));
    }

    const gemUsage = events.find((e) => e.source === 'gemini' && e.kind === 'usage');
    assert.deepEqual(
      { input: gemUsage.input, cache: gemUsage.cache, write: gemUsage.write, output: gemUsage.output, think: gemUsage.think },
      { input: 300, cache: 200, write: 0, output: 110, think: 30 }
    );

    const ocUsage = events.find((e) => e.source === 'opencode' && e.kind === 'usage');
    assert.deepEqual(
      { input: ocUsage.input, cache: ocUsage.cache, write: ocUsage.write, output: ocUsage.output, think: ocUsage.think },
      { input: 150, cache: 400, write: 20, output: 85, think: 25 }
    );
  });
});

test('symlinks below source root are skipped, malformed lines counted, source filter and no-env fallback respected', async () => {
  await withTempDir(async (tmp) => {
    const home = path.join(tmp, 'home');
    const outside = path.join(tmp, 'outside');
    await writeJsonl(path.join(outside, 'secret.jsonl'), [
      { timestamp: '2026-08-01T00:00:00.000Z', type: 'session_meta', payload: { id: 'escaped' } },
      { timestamp: '2026-08-01T00:00:01.000Z', type: 'event_msg', payload: { type: 'user_message', message: 'SHOULD_NOT_READ' } },
    ]);

    const codexDir = path.join(home, '.codex/sessions/2026/08/01');
    await mkdir(codexDir, { recursive: true });
    await symlink(outside, path.join(codexDir, 'linked-dir'));
    await symlink(path.join(outside, 'secret.jsonl'), path.join(codexDir, 'linked-file.jsonl'));
    await writeJsonl(path.join(codexDir, 'valid-with-bad-line.jsonl'), [
      '{not valid json',
      { timestamp: '2026-08-01T00:00:00.000Z', type: 'session_meta', payload: { id: 'ok-1' } },
      { timestamp: '2026-08-01T00:00:01.000Z', type: 'event_msg', payload: { type: 'user_message', message: 'Valid prompt' } },
    ]);

    await writeJson(path.join(home, '.gemini/tmp/h1/chats/broken.json'), '{broken json');

    const events = [];
    const stats = await collect({ home, roots: [], emit: (e) => events.push(e) });
    assertEventInvariants(events);
    assert.equal(stats.files, 2);
    assert.equal(stats.skipped, 2);
    assert.equal(stats.malformed, 2);
    assert.equal(events.length, 1);
    assert.equal(events[0].text, 'Valid prompt');

    // Source filtering
    const piOnly = [];
    const piStats = await collect({ home, roots: [], sources: ['pi'], emit: (e) => piOnly.push(e) });
    assert.deepEqual(piStats, { files: 0, skipped: 0, malformed: 0 });
    assert.equal(piOnly.length, 0);

    // No environment fallback when home omitted
    const emptyEvents = [];
    const emptyStats = await collect({ emit: (e) => emptyEvents.push(e) });
    assert.deepEqual(emptyStats, { files: 0, skipped: 0, malformed: 0 });
    assert.equal(emptyEvents.length, 0);
  });
});

test('antigravity prefers transcript_full, supports app dirs, unwraps prompts, normalizes models, and keeps stable ids', async () => {
  await withTempDir(async (tmp) => {
    const home = path.join(tmp, 'home');
    const backup = path.join(tmp, 'backup');

    const fullRecords = [
      {
        step_index: 0,
        type: 'USER_INPUT',
        created_at: '2026-09-01T10:00:00.000Z',
        source: 'SYSTEM',
        content: '<USER_REQUEST>Should be skipped by source</USER_REQUEST>',
      },
      {
        step_index: 1,
        type: 'USER_INPUT',
        created_at: '2026-09-01T10:00:01.000Z',
        source: 'USER_EXPLICIT',
        content:
          '<ADDITIONAL_METADATA>meta</ADDITIONAL_METADATA>\n<USER_SETTINGS_CHANGE>mode=fast</USER_SETTINGS_CHANGE>\n<USER_REQUEST>\nFix the login flow\n</USER_REQUEST>',
      },
      {
        step_index: 2,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-09-01T10:00:02.000Z',
        model: 'gemini-4-neon-high',
        thinking: 'AGY_HIDDEN_THOUGHT',
        content: 'Fixed login flow.',
        input_tokens: 150,
        cache_read_tokens: 1000,
        cache_write_tokens: 40,
        output_tokens: 90,
        thinking_tokens: 30,
        tool_calls: [
          { id: 'tc-read-1', name: 'read_file' },
          { id: 'tc-edit-1', name: 'edit_file' },
          { id: 'tc-edit-2', name: 'default_api:write_to_file' },
        ],
      },
      {
        step_index: 3,
        type: 'CHECKPOINT',
        created_at: '2026-09-01T10:00:03.000Z',
        content: 'CHECKPOINT_SHOULD_NOT_EMIT_REPLY',
        input_tokens: 80,
        cache_read_tokens: 500,
        output_tokens: 25,
      },
      {
        step_index: 4,
        type: 'USER_INPUT',
        created_at: '2026-09-01T10:00:04.000Z',
        source: 'USER',
        content:
          '<t3_code_instructions>rules</t3_code_instructions><runtime_info>linux</runtime_info><user_request>Add unit tests</user_request>',
      },
      {
        step_index: 5,
        type: 'USER_INPUT',
        created_at: '2026-09-01T10:00:05.000Z',
        source: 'USER_EXPLICIT',
        content: '<t3_code_instructions>truncated compact header without closing tag...',
      },
      {
        step_index: 10,
        type: 'USER_INPUT',
        created_at: '2026-09-01T10:00:10.000Z',
        source: 'USER_EXPLICIT',
        content: '<USER_REQUEST>\nTruncated native prompt without closing tag',
      },
      {
        step_index: 6,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-09-01T10:00:06.000Z',
        model: 'gemini-4-hydrogen-tiered-high',
        content: 'Added tests.',
        input_tokens: 200,
        cache_read_tokens: 0,
        output_tokens: 50,
      },
      {
        step_index: 7,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-09-01T10:00:07.000Z',
        model: 'claude-sonnet-4-6-thinking',
        content: 'Reviewed diff.',
        input_tokens: 100,
        cache_read_tokens: 200,
        output_tokens: 30,
      },
      {
        step_index: 8,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-09-01T10:00:08.000Z',
        model: 'gemini-3.1-pro-high',
        content: 'Checked edge cases.',
        input_tokens: 120,
        cache_read_tokens: 300,
        output_tokens: 40,
      },
      {
        step_index: 9,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-09-01T10:00:09.000Z',
        model: 'gemini-3.8-live-extended-thinking',
        content: 'All green.',
        input_tokens: 60,
        cache_read_tokens: 0,
        output_tokens: 20,
      },
    ];

    const conv1Logs = path.join(home, '.gemini/antigravity/brain/conv-full/.system_generated/logs');
    await writeJsonl(path.join(conv1Logs, 'transcript_full.jsonl'), fullRecords);
    // Compact sibling must not be read or double-counted when transcript_full.jsonl exists
    await writeJsonl(path.join(conv1Logs, 'transcript.jsonl'), [
      {
        step_index: 99,
        type: 'USER_INPUT',
        created_at: '2026-09-01T10:05:00.000Z',
        content: 'SHOULD_NOT_BE_READ_FROM_COMPACT',
      },
    ]);
    // Database and protobuf files must be ignored
    await writeFile(path.join(home, '.gemini/antigravity/brain/state.db'), 'SQLITE_BINARY');
    await writeFile(path.join(conv1Logs, 'snapshot.pb'), 'PROTO_BINARY');

    // Fallback to transcript.jsonl when transcript_full.jsonl is absent, across all 3 extra app dirs
    const extraApps = [
      ['antigravity-cli', 'conv-cli', 'CLI prompt'],
      ['antigravity-ide', 'conv-ide', 'IDE prompt'],
      ['antigravity-acp', 'conv-acp', 'ACP prompt'],
    ];
    for (const [appDir, convId, promptText] of extraApps) {
      await writeJsonl(
        path.join(home, `.gemini/${appDir}/brain/${convId}/.system_generated/logs/transcript.jsonl`),
        [
          { step_index: 0, type: 'USER_INPUT', created_at: '2026-09-02T10:00:00.000Z', content: promptText },
          {
            step_index: 1,
            type: 'PLANNER_RESPONSE',
            created_at: '2026-09-02T10:00:01.000Z',
            model: 'gemini-3.1-pro-low',
            content: 'Done.',
            input_tokens: 10,
            output_tokens: 5,
          },
        ]
      );
    }

    // Backup copy with only transcript.jsonl for conv-full to verify stable IDs across full vs compact
    await writeJsonl(
      path.join(backup, '.gemini/antigravity/brain/conv-full/.system_generated/logs/transcript.jsonl'),
      fullRecords
    );

    const events = [];
    const stats = await collect({ home, roots: [], sources: ['antigravity'], emit: (e) => events.push(e) });
    assert.deepEqual(stats, { files: 4, skipped: 0, malformed: 0 });
    assertEventInvariants(events);

    const conv1 = events.filter((e) => e.session === 'antigravity:conv-full');
    const prompts = conv1.filter((e) => e.kind === 'prompt');
    assert.deepEqual(
      prompts.map((p) => p.text),
      ['Fix the login flow', 'Add unit tests', 'Truncated native prompt without closing tag']
    );

    const replies = conv1.filter((e) => e.kind === 'reply');
    assert.equal(replies.length, 5);
    assert.ok(replies.every((r) => !r.text.includes('AGY_HIDDEN_THOUGHT')));
    assert.ok(replies.every((r) => !r.text.includes('CHECKPOINT_SHOULD_NOT_EMIT_REPLY')));
    assert.deepEqual(
      replies.map((r) => r.model),
      [
        'gemini-4-neon',
        'gemini-4-hydrogen',
        'claude-sonnet-4-6',
        'gemini-3.1-pro',
        'gemini-3.8-live-extended-thinking',
      ]
    );

    const usages = conv1.filter((e) => e.kind === 'usage');
    assert.equal(usages.length, 6);
    assert.deepEqual(
      {
        model: usages[0].model,
        input: usages[0].input,
        cache: usages[0].cache,
        write: usages[0].write,
        output: usages[0].output,
        think: usages[0].think,
      },
      { model: 'gemini-4-neon', input: 150, cache: 1000, write: 40, output: 90, think: 30 }
    );
    // CHECKPOINT inherits currentModel and emits usage only
    assert.deepEqual(
      {
        model: usages[1].model,
        input: usages[1].input,
        cache: usages[1].cache,
        write: usages[1].write,
        output: usages[1].output,
        think: usages[1].think,
      },
      { model: 'gemini-4-neon', input: 80, cache: 500, write: 0, output: 25, think: 0 }
    );

    const edits = conv1.filter((e) => e.kind === 'edit');
    assert.equal(edits.length, 2);

    // All three extra app dirs were collected
    for (const [, convId, promptText] of extraApps) {
      const p = events.find((e) => e.session === `antigravity:${convId}` && e.kind === 'prompt');
      assert.equal(p?.text, promptText);
    }

    // Stable IDs between transcript_full.jsonl and transcript.jsonl backup
    const backupEvents = [];
    await collect({ home: backup, roots: [], sources: ['antigravity'], emit: (e) => backupEvents.push(e) });
    assert.deepEqual(
      backupEvents.map((e) => e.id),
      conv1.map((e) => e.id),
      'event ids must be stable between transcript_full.jsonl and transcript.jsonl'
    );
  });
});

test('antigravity skips symlinks below brain and respects source filtering', async () => {
  await withTempDir(async (tmp) => {
    const home = path.join(tmp, 'home');
    const outside = path.join(tmp, 'outside');
    await writeJsonl(path.join(outside, 'secret.jsonl'), [
      { step_index: 0, type: 'USER_INPUT', created_at: '2026-09-05T10:00:00.000Z', content: 'SHOULD_NOT_READ' },
    ]);

    const brainDir = path.join(home, '.gemini/antigravity/brain');
    await mkdir(brainDir, { recursive: true });
    await symlink(outside, path.join(brainDir, 'linked-conv'));

    // Preferred transcript_full.jsonl is a symlink; collector should skip it and fall back to transcript.jsonl
    const fallbackLogs = path.join(brainDir, 'conv-fallback/.system_generated/logs');
    await mkdir(fallbackLogs, { recursive: true });
    await symlink(path.join(outside, 'secret.jsonl'), path.join(fallbackLogs, 'transcript_full.jsonl'));
    await writeJsonl(path.join(fallbackLogs, 'transcript.jsonl'), [
      { step_index: 0, type: 'USER_INPUT', created_at: '2026-09-05T10:01:00.000Z', content: 'Fallback prompt' },
    ]);

    // Unrelated Codex log should be excluded when sources: ['antigravity']
    await writeJsonl(path.join(home, '.codex/sessions/2026/09/05/rollout.jsonl'), [
      { timestamp: '2026-09-05T10:00:00.000Z', type: 'session_meta', payload: { id: 'c1' } },
      { timestamp: '2026-09-05T10:00:01.000Z', type: 'event_msg', payload: { type: 'user_message', message: 'Codex msg' } },
    ]);

    const events = [];
    const stats = await collect({ home, roots: [], sources: ['antigravity'], emit: (e) => events.push(e) });
    assertEventInvariants(events);
    assert.deepEqual(stats, { files: 1, skipped: 2, malformed: 0 });
    assert.equal(events.length, 1);
    assert.equal(events[0].source, 'antigravity');
    assert.equal(events[0].text, 'Fallback prompt');
  });
});
