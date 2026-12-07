import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initTheme, type ExtensionAPI, type ExtensionCommandContext, type SessionEntry, type Theme } from '@earendil-works/pi-coding-agent';
import { getCapabilities, setCapabilities, visibleWidth } from '@earendil-works/pi-tui';
import install from '../index.ts';
import { fileSnapshots, latestReply } from '../lib/sources.ts';

const text = (value: string) => ({ type: 'text', text: value });
const entry = (message: object) => ({ type: 'message', message }) as SessionEntry;
const assistant = (...content: object[]) => entry({ role: 'assistant', content });
const call = (id: string, name: string, args: object) => ({ type: 'toolCall', id, name, arguments: args });
const result = (toolCallId: string, toolName: string, body: string, isError = false, ...rest: object[]) =>
  entry({ role: 'toolResult', toolCallId, toolName, isError, content: [text(body), ...rest] });

test('latest reply uses only assistant text on the supplied branch', () => {
  const branch = [assistant(text('Old')), assistant(text('# New'), { type: 'thinking', thinking: 'hidden' }, text('Body'))];
  const aborted = entry({ role: 'assistant', stopReason: 'aborted', content: [text('Partial')] });
  const failed = entry({ role: 'assistant', stopReason: 'error', content: [text('Failed')] });
  const other = [aborted, failed, entry({ role: 'user', content: 'User' }), assistant(call('1', 'read', { path: 'a.md' }))];
  assert.deepEqual(latestReply([...branch, ...other]), { title: 'Latest assistant reply', body: '# New\n\nBody' });
  assert.equal(latestReply(branch.slice(0, 1))?.body, 'Old');
  assert.equal(latestReply(other), undefined);
});

test('only matching successful Markdown reads produce file snapshots', () => {
  const offBranch = result('stray', 'read', 'Unmatched result');
  const branch = [
    assistant(call('1', 'read', { path: 'guide.MD' }), call('2', 'Read', { file_path: '/tmp/plan.markdown', offset: 7 }),
      call('3', 'read', { path: 'secret.md' }), call('4', 'read', { path: 'notes.txt' }),
      call('5', 'read', { path: 'image.md' }), call('6', 'read', { path: 'wrong-tool.md' })),
    offBranch,
    result('1', 'read', '# Original'),
    result('2', 'Read', '7\t## Section\n8\t\n9\t    code\n[Output truncated; use offset/limit.]', false, text('post-read hook')),
    result('3', 'read', 'Permission denied', true),
    result('4', 'read', 'Not markdown'),
    result('5', 'read', 'Image', false, { type: 'image' }),
    result('6', 'other', 'Wrong tool'),
    assistant(call('7', 'read', { path: 'guide.MD' })),
    result('7', 'read', '# Updated'),
    assistant(call('8', 'read', { path: 'guide.MD' })),
    result('8', 'read', 'Permission denied', true),
    assistant(call('reused', 'read', { path: 'unfinished.md' })),
    assistant(call('reused', 'read', { path: 'plain.txt' })),
    result('reused', 'read', 'Plain text'),
  ];
  assert.deepEqual(fileSnapshots(branch), [
    { title: 'guide.MD', body: '# Updated' },
    { title: '/tmp/plan.markdown', body: '## Section\n\n    code\n[Output truncated; use offset/limit.]' },
  ]);
  assert.deepEqual(fileSnapshots(branch.slice(1)), [{ title: 'guide.MD', body: '# Updated' }]);
});

function harness(branch: SessionEntry[] = []) {
  type Command = Parameters<ExtensionAPI['registerCommand']>[1];
  const commands = new Map<string, Command>();
  install({ registerCommand: (name, value) => commands.set(name, value) });
  const notices: string[] = [];
  const screens: (readonly string[])[] = [];
  const keys: Record<string, string> = { pgdown: 'tui.select.pageDown', pgup: 'tui.select.pageUp' };
  const terminal = { rows: 14 };
  let requests = 0;
  let inspected = 0;
  const plain = { fg: (_color: string, value: string) => value } as Theme;
  const ctx = {
    hasUI: true,
    mode: 'tui',
    isIdle: () => true,
    sessionManager: { getBranch: () => { inspected++; return branch; } },
    ui: {
      notify: (message: string) => notices.push(message),
      editor: async (): Promise<string | undefined> => '# Pasted',
      select: async (_message: string, options: string[]): Promise<string | undefined> => options[0],
      custom: async (factory: Parameters<ExtensionCommandContext['ui']['custom']>[0]) => {
        let closed = false;
        const panel = await factory(
          { terminal, requestRender: () => { requests++; } } as unknown as Parameters<typeof factory>[0],
          plain,
          { matches: (data: string, key: string) => keys[data] === key } as Parameters<typeof factory>[2],
          () => { closed = true; },
        );
        screens.push(panel.render(72));
        panel.handleInput?.('pgdown');
        screens.push(panel.render(40));
        panel.handleInput?.('pgup');
        panel.invalidate();
        screens.push(panel.render(72));
        panel.handleInput?.('\x1b');
        assert.ok(closed);
      },
    },
  };
  return {
    commands, notices, screens, ctx, requests: () => requests, inspected: () => inspected,
    run: (args: string) => commands.get('markdown')!.handler(args, ctx as unknown as ExtensionCommandContext),
  };
}

test('command renders, scrolls, reflows and dismisses a themed preview', async t => {
  initTheme('dark');
  const capabilities = getCapabilities();
  setCapabilities({ ...capabilities, hyperlinks: true });
  t.after(() => setCapabilities(capabilities));
  const body = ['# Preview heading', '', '**Important** [link](https://example.com)\x1b[2J', '',
    ...Array.from({ length: 20 }, (_, i) => `- Step ${i + 1}`)].join('\n');
  const h = harness([assistant(text(body))]);
  assert.deepEqual([...h.commands.keys()], ['markdown']);
  await h.run('');
  const [first, second, back] = h.screens;
  assert.match(first.join('\n'), /Preview heading/);
  assert.match(first.join('\n'), /Important.*\\u001b\[2J/);
  assert.doesNotMatch(first.join('\n'), /# Preview heading|\*\*Important\*\*|\x1b(?:\]8|\[2J)/);
  assert.match(second.at(-1)!, /Lines 9–16/);
  assert.ok(second.every(line => visibleWidth(line) <= 40));
  assert.deepEqual(first, back);
  assert.equal(h.requests(), 2);
});

test('command supports paste and file pickers without previewing cancelled input', async () => {
  initTheme('dark');
  const h = harness([assistant(call('1', 'Read', { file_path: '/tmp/example.md' })), result('1', 'Read', '1\t# From file')]);
  await h.run('paste');
  assert.match(h.screens[0].join('\n'), /Pasted Markdown.*\n.*Pasted/);
  await h.run('file');
  assert.match(h.screens[3].join('\n'), /Read snapshot · \/tmp\/example\.md.*\n.*From file/);
  assert.doesNotMatch(h.screens[3].join('\n'), /1\t/);
  h.ctx.ui.select = async () => undefined;
  h.ctx.ui.editor = async () => undefined;
  await h.run('paste');
  await h.run('file');
  assert.equal(h.screens.length, 6);
});

test('command guards RPC, active turns, missing content, and unsupported arguments', async () => {
  const h = harness();
  h.ctx.mode = 'rpc';
  await h.run('file');
  h.ctx.mode = 'tui';
  h.ctx.isIdle = () => false;
  await h.run('file');
  assert.equal(h.inspected(), 0);
  h.ctx.isIdle = () => true;
  await h.run('file');
  await h.run('');
  await h.run('file private.md');
  assert.deepEqual(h.notices.map(value => value.split(' ').slice(0, 2).join(' ')), [
    'Markdown preview', 'Wait for', 'No Markdown', 'No assistant', 'Usage: /markdown',
  ]);
  assert.equal(h.screens.length, 0);
});
