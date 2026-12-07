import { getMarkdownTheme, type ExtensionCommandContext } from '@earendil-works/pi-coding-agent';
import { Markdown, matchesKey, truncateToWidth } from '@earendil-works/pi-tui';
import type { MarkdownSnapshot } from './sources.ts';
import { styleMarkdown } from './style.ts';

export function terminalText(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,
    char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

export function singleLine(text: string): string {
  return terminalText(text).replace(/\n/g, '\\n').replace(/\t/g, '\\t');
}

export function showMarkdown(ctx: ExtensionCommandContext, snapshot: MarkdownSnapshot): Promise<void> {
  return ctx.ui.custom<void>((tui, theme, keys, done) => {
    const markdown = new Markdown(terminalText(styleMarkdown(snapshot.body)), 0, 0, getMarkdownTheme());
    let offset = 0;
    let pageSize = 1;
    let lastOffset = 0;
    let cachedWidth = 0;
    let lines: string[] = [];

    return {
      render(width) {
        if (width !== cachedWidth) {
          cachedWidth = width;
          // Preview text without opening files, fetching images, or emitting clickable links.
          lines = markdown.render(width).map(line => line.replace(/\x1b\]8;;[^\x1b\x07]*(?:\x1b\\|\x07)/g, ''));
        }
        pageSize = Math.max(1, tui.terminal.rows - 6);
        lastOffset = Math.max(0, lines.length - pageSize);
        offset = Math.max(0, Math.min(offset, lastOffset));
        const start = lines.length ? offset + 1 : 0;
        const end = Math.min(offset + pageSize, lines.length);
        return [
          truncateToWidth(theme.fg('accent', singleLine(snapshot.title)), width),
          ...lines.slice(offset, end),
          truncateToWidth(theme.fg('muted', `Lines ${start}–${end} of ${lines.length} · ↑↓ / PgUp / PgDn · Esc: close`), width),
        ];
      },
      handleInput(data: string) {
        if (keys.matches(data, 'tui.select.cancel') || matchesKey(data, 'escape')) return done();
        if (keys.matches(data, 'tui.select.up')) offset--;
        else if (keys.matches(data, 'tui.select.down')) offset++;
        else if (keys.matches(data, 'tui.select.pageUp')) offset -= pageSize;
        else if (keys.matches(data, 'tui.select.pageDown')) offset += pageSize;
        else if (matchesKey(data, 'home')) offset = 0;
        else if (matchesKey(data, 'end')) offset = lastOffset;
        else return;
        tui.requestRender();
      },
      invalidate() {
        cachedWidth = 0;
        markdown.invalidate();
      },
    };
  });
}
