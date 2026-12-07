import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initTheme, getMarkdownTheme, type ExtensionAPI, type ExtensionCommandContext, type SessionEntry, type Theme } from '@earendil-works/pi-coding-agent';
import { Markdown, getCapabilities, setCapabilities, visibleWidth } from '@earendil-works/pi-tui';
import install from '../index.ts';
import { fileSnapshots, latestReply } from '../lib/sources.ts';
import { styleMarkdown } from '../lib/style.ts';

const text = (value: string) => ({ type: 'text', text: value });
const entry = (message: object) => ({ type: 'message', message }) as SessionEntry;
const assistant = (...content: object[]) => entry({ role: 'assistant', content });
const call = (id: string, name: string, args: object) => ({ type: 'toolCall', id, name, arguments: args });
const result = (toolCallId: string, toolName: string, body: string, isError = false, ...rest: object[]) =>
  entry({ role: 'toolResult', toolCallId, toolName, isError, content: [text(body), ...rest] });

test('assistant replies render in the compact layout while other surfaces keep pi styling', () => {
  initTheme('dark');
  install({ registerCommand() {}, registerMarkdownTransformer() {} });
  const sample = '# Top\n\n### Section\n\n```ts\nconst x = 1\n```\n\n---\n\n> ### Quoted\n\n#### Sub\n\n- [x] Done';
  const theme = () => getMarkdownTheme();
  const plain = (markdown: Markdown) => markdown.render(60).map(line => line.trimEnd()).join('\n').replace(/\x1b\[[0-9;]*m/g, '');
  const assistant = new Markdown(sample, 0, 0, theme(), undefined, { transform: styleMarkdown });
  const rendered = plain(assistant);
  assert.doesNotMatch(rendered, /^#/m);
  assert.doesNotMatch(rendered, /```/);
  assert.match(rendered, /^const x = 1$/m);
  assert.match(rendered, /^---$/m);
  assert.match(rendered, /☑ Done/);
  assert.match(rendered, /│ Quoted/);
  assert.doesNotMatch(rendered, /│ ###/);
  assert.deepEqual(assistant.render(60), assistant.render(60));

  const headingColor = /^\x1b\[[0-9;]*m/.exec(theme().heading('X'))![0];
  assert.ok(assistant.render(60).every(line => !line.includes(headingColor)));

  const user = new Markdown(sample, 0, 1, theme(), { color: (text: string) => text }, { transform: (text: string) => text });
  const userRendered = plain(user);
  assert.match(userRendered, /### Section/);
  assert.match(userRendered, /```/);

  const thinking = new Markdown(sample, 0, 0, theme(), { italic: true }, { transform: (text: string) => text });
  assert.match(plain(thinking), /### Section/);
});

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

test('inline formatting is display-only, assistant-scoped, and also supports streaming', () => {
  type Registration = Parameters<ExtensionAPI['registerMarkdownTransformer']>;
  let registration: Registration | undefined;
  install({ registerCommand() {}, registerMarkdownTransformer: (...args) => { registration = args; } });
  assert.ok(registration);
  const [transform, options] = registration;
  assert.deepEqual(options, { messageTypes: ['assistant'] });
  const source = '### Section\n\n- [x] Done\n- [ ] Next';
  const branch = [assistant(text(source))];
  assert.equal(transform(source, { messageType: 'assistant', isStreaming: true, availableWidth: 80 }), '## Section\n\n- ☑ Done\n- ☐ Next');
  assert.equal(latestReply(branch)?.body, source);
});

test('terminal style preserves fenced, indented, nested, quoted, and inline examples', () => {
  const samples = [
    '```md\n### Heading\n- [x] Not a task\n```',
    '~~~\n### Unfinished fence\n- [x] Still code',
    '    ### Indented code\n    - [x] Indented code',
    '> ### Quoted heading\n> - [x] Quoted task',
    '- Parent\n  - [x] Nested task',
    '[x] Inline text and `### Inline code`',
    '<!--\n### Comment\n- [ ] Comment\n-->',
  ].join('\n\n');
  assert.equal(styleMarkdown(samples), samples);
  const completeExamples = samples.replace('Still code', 'Still code\n~~~');
  const body = `### Actual section\n\n${completeExamples}\n\n1. [X] Done\n2. [ ] Pending\n`;
  const styled = `## Actual section\n\n${completeExamples}\n\n1. ☑ Done\n2. ☐ Pending\n`;
  assert.equal(styleMarkdown(body), styled);
  assert.equal(styleMarkdown(styled), styled);
});

function harness(branch: SessionEntry[] = []) {
  type Command = Parameters<ExtensionAPI['registerCommand']>[1];
  const commands = new Map<string, Command>();
  install({ registerCommand: (name, value) => commands.set(name, value), registerMarkdownTransformer() {} });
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
    ...Array.from({ length: 20 }, (_, i) => `- [${i ? ' ' : 'x'}] Step ${i + 1}`)].join('\n');
  const h = harness([assistant(text(body))]);
  assert.deepEqual([...h.commands.keys()], ['markdown']);
  await h.run('');
  const [first, second, back] = h.screens;
  assert.match(first.join('\n'), /Preview heading/);
  assert.match(first.join('\n'), /Important.*\\u001b\[2J/);
  assert.match(first.join('\n'), /☑.*Step 1/);
  assert.match(first.join('\n'), /☐.*Step 2/);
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
