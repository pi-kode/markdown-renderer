import type { SessionEntry } from '@earendil-works/pi-coding-agent';

export interface MarkdownSnapshot {
  title: string;
  body: string;
}

export function latestReply(branch: readonly SessionEntry[]): MarkdownSnapshot | undefined {
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (entry.type !== 'message' || entry.message.role !== 'assistant') continue;
    if (entry.message.stopReason === 'error' || entry.message.stopReason === 'aborted') continue;
    const body = entry.message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n\n');
    if (body.trim()) return { title: 'Latest assistant reply', body };
  }
  return undefined;
}

function unnumber(text: string, start: number): string {
  return text.split('\n').map((line, i) => {
    const prefix = `${start + i}\t`;
    return line.startsWith(prefix) ? line.slice(prefix.length) : line;
  }).join('\n');
}

export function fileSnapshots(branch: readonly SessionEntry[]): MarkdownSnapshot[] {
  const pending = new Map<string, { tool: 'read' | 'Read'; path: string; offset: number }>();
  const snapshots = new Map<string, MarkdownSnapshot>();
  for (const entry of branch) {
    if (entry.type !== 'message') continue;
    const { message } = entry;
    if (message.role === 'assistant') {
      // A new assistant message cannot be the source of an earlier, unfinished read.
      pending.clear();
      for (const block of message.content) {
        if (block.type !== 'toolCall' || (block.name !== 'read' && block.name !== 'Read')) continue;
        const path = block.name === 'Read' ? block.arguments.file_path : block.arguments.path;
        if (typeof path !== 'string' || !/\.(?:md|markdown|mdown|mkd)$/i.test(path)) continue;
        const offset = block.arguments.offset;
        pending.set(block.id, { tool: block.name, path, offset: typeof offset === 'number' ? offset : 1 });
      }
      continue;
    }
    if (message.role !== 'toolResult') continue;
    const call = pending.get(message.toolCallId);
    if (!call || call.tool !== message.toolName) continue;
    pending.delete(message.toolCallId);
    if (message.isError || message.content.some(block => block.type === 'image')) continue;
    // Both readers put file text first. Do not mix in extra blocks from post-read hooks.
    const result = message.content[0];
    if (result?.type !== 'text' || !result.text.trim()) continue;
    if (result.text === '<system-reminder>The file exists but is empty.</system-reminder>') continue;
    const body = call.tool === 'Read' ? unnumber(result.text, call.offset) : result.text;
    if (!body.trim()) continue;
    snapshots.delete(call.path);
    snapshots.set(call.path, { title: call.path, body });
  }
  return [...snapshots.values()].reverse();
}
