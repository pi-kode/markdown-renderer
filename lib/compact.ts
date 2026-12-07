import { Markdown } from '@earendil-works/pi-tui';

// Assistant replies are drawn by pi-tui's Markdown component, which pi-tui does
// not expose for replacement. Pi aliases this package to its own instance, so
// replacing prototype methods here reaches the renderer that draws the chat.
// Only assistant-rendered instances are changed; everything else keeps pi's
// styling.
const APPLIED = Symbol.for('@pi-kode/markdown-renderer.compact-assistant');

interface MarkdownLike {
  paddingY: number;
  defaultTextStyle?: unknown;
  options?: { transform?: unknown };
  theme: {
    bold(text: string): string;
    italic(text: string): string;
    underline(text: string): string;
    codeBlock(text: string): string;
    hr(text: string): string;
    highlightCode?: (code: string, lang?: string) => string[];
  };
  blockHighlightedCode?: Map<string, string[]>;
  renderToken(token: TokenLike, width: number, nextTokenType?: string, styleContext?: unknown): string[];
  renderInlineTokens(tokens: unknown[], styleContext?: unknown): string;
  getStylePrefix(style: (text: string) => string): string;
}

interface TokenLike {
  type: string;
  depth?: number;
  tokens?: unknown[];
  text?: string;
  lang?: string;
}

function isAssistantMarkdown(markdown: MarkdownLike): boolean {
  // assistant-message.ts constructs text blocks with paddingY=0, no default
  // text style, and a transform function. User messages use paddingY=1;
  // thinking and custom messages pass a default text style.
  return markdown.paddingY === 0
    && markdown.defaultTextStyle === undefined
    && typeof markdown.options?.transform === 'function';
}

function renderHeading(markdown: MarkdownLike, token: TokenLike, nextTokenType?: string): string[] {
  const style = token.depth === 1
    ? (text: string) => markdown.theme.bold(markdown.theme.italic(markdown.theme.underline(text)))
    : (text: string) => markdown.theme.bold(text);
  const context = { applyText: style, stylePrefix: markdown.getStylePrefix(style) };
  const lines = [markdown.renderInlineTokens(token.tokens ?? [], context)];
  if (nextTokenType && nextTokenType !== 'space') lines.push('');
  return lines;
}

function renderCode(markdown: MarkdownLike, token: TokenLike, nextTokenType?: string): string[] {
  const lines: string[] = [];
  const highlight = markdown.theme.highlightCode;
  if (highlight) {
    const key = `${token.lang ?? ''}\0${token.text ?? ''}`;
    let highlighted = markdown.blockHighlightedCode?.get(key);
    if (!highlighted) {
      highlighted = highlight(token.text ?? '', token.lang || undefined);
      markdown.blockHighlightedCode?.set(key, highlighted);
    }
    lines.push(...highlighted);
  } else {
    for (const line of (token.text ?? '').split('\n')) lines.push(markdown.theme.codeBlock(line));
  }
  if (nextTokenType && nextTokenType !== 'space') lines.push('');
  return lines;
}

function renderRule(markdown: MarkdownLike, nextTokenType?: string): string[] {
  const lines = ['---'];
  if (nextTokenType && nextTokenType !== 'space') lines.push('');
  return lines;
}

export function installCompactAssistantRendering(): void {
  const prototype = Markdown.prototype as unknown as Record<string | symbol, unknown>;
  if (prototype[APPLIED]) return;
  const original = prototype.renderToken as MarkdownLike['renderToken'] | undefined;
  if (typeof original !== 'function') return;
  prototype.renderToken = function (this: MarkdownLike, token: TokenLike, width: number, nextTokenType?: string, styleContext?: unknown) {
    if (!isAssistantMarkdown(this)) return original.call(this, token, width, nextTokenType, styleContext);
    switch (token.type) {
      case 'heading':
        return renderHeading(this, token, nextTokenType);
      case 'code':
        return renderCode(this, token, nextTokenType);
      case 'hr':
        return renderRule(this, nextTokenType);
      default:
        return original.call(this, token, width, nextTokenType, styleContext);
    }
  };
  prototype[APPLIED] = true;
}
