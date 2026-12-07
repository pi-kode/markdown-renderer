import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { fileSnapshots, latestReply, type MarkdownSnapshot } from './lib/sources.ts';
import { showMarkdown, singleLine } from './lib/viewer.ts';
import { styleMarkdown } from './lib/style.ts';
import { installCompactAssistantRendering } from './lib/compact.ts';

export default function install(pi: Pick<ExtensionAPI, 'registerCommand' | 'registerMarkdownTransformer'>): void {
  installCompactAssistantRendering();
  pi.registerMarkdownTransformer(styleMarkdown, { messageTypes: ['assistant'] });
  pi.registerCommand('markdown', {
    description: 'Preview Markdown: /markdown [paste|file]',
    handler: async (args, ctx) => {
      if (!ctx.hasUI || ctx.mode !== 'tui' || !ctx.ui.custom) {
        ctx.ui.notify('Markdown preview requires the pi terminal UI.', 'warning');
        return;
      }
      if (!ctx.isIdle()) {
        ctx.ui.notify('Wait for the current turn to finish before opening a preview.', 'warning');
        return;
      }
      let snapshot: MarkdownSnapshot | undefined;
      switch (args.trim()) {
        case '':
          snapshot = latestReply(ctx.sessionManager.getBranch());
          if (!snapshot) ctx.ui.notify('No assistant reply to preview.', 'info');
          break;
        case 'paste': {
          const body = await ctx.ui.editor('Paste or enter Markdown to preview', '');
          if (body?.trim()) snapshot = { title: 'Pasted Markdown', body };
          break;
        }
        case 'file': {
          const files = fileSnapshots(ctx.sessionManager.getBranch());
          if (!files.length) {
            ctx.ui.notify('No Markdown file reads in this branch. Ask pi to read the file first.', 'info');
            break;
          }
          const choices = files.map(({ title }, i) => `${i + 1}. ${singleLine(title)}`);
          const choice = await ctx.ui.select('Preview a recorded Read result (may be partial or stale)', choices);
          if (choice !== undefined) snapshot = files[choices.indexOf(choice)];
          if (snapshot) snapshot = { ...snapshot, title: `Read snapshot · ${snapshot.title}` };
          break;
        }
        default:
          ctx.ui.notify('Usage: /markdown [paste|file]', 'warning');
      }
      if (snapshot) await showMarkdown(ctx, snapshot);
    },
  });
}
