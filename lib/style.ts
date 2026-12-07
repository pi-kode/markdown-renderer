import { Lexer, type Tokens } from 'marked';

// Only rewrite complete block tokens. Source-like punctuation in code, quotes,
// or inline text is left to pi's renderer unchanged.
export function styleMarkdown(markdown: string): string {
  if (!/^ {0,3}(?:#{3,6}(?:[ \t]|$)|(?:[-+*]|\d{1,9}[.)])[ \t]+\[[ xX]\])/m.test(markdown)) return markdown;

  const source = markdown.replace(/\r\n?/g, '\n');
  const edits: { start: number; end: number; text: string }[] = [];
  let offset = 0;
  for (const token of Lexer.lex(source, { gfm: true })) {
    // Fail open if lexer normalization prevents an exact source mapping.
    if (!source.startsWith(token.raw, offset)) return markdown;
    if (token.type === 'heading' && (token as Tokens.Heading).depth >= 3) {
      const marker = /^ {0,3}(#{3,6})(?=[ \t]|$)/.exec(token.raw);
      if (marker) edits.push({ start: offset + marker[0].length - marker[1].length, end: offset + marker[0].length, text: '##' });
    }
    if (token.type === 'list') {
      let itemOffset = offset;
      for (const item of (token as Tokens.List).items) {
        if (!source.startsWith(item.raw, itemOffset)) break;
        if (item.task) {
          const box = /^( {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+)\[([ xX])\](?=[ \t]|$)/.exec(item.raw);
          if (box) edits.push({ start: itemOffset + box[1].length, end: itemOffset + box[0].length, text: item.checked ? '☑' : '☐' });
        }
        itemOffset += item.raw.length;
      }
    }
    offset += token.raw.length;
  }
  if (!edits.length || offset !== source.length) return markdown;

  let styled = '';
  let cursor = 0;
  for (const edit of edits) {
    styled += source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return styled + source.slice(cursor);
}
