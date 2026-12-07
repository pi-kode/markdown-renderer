# @pi-kode/markdown-renderer

Render assistant replies inline in pi's terminal, or open a scrollable Markdown viewer. Once the extension is loaded, assistant replies use a compact terminal layout: headings are bold without `#` markers, fenced code renders as highlighted lines with no fence or indent, rules are `---`, and top-level task lists use `☑` / `☐` glyphs. No `/markdown` command is needed for inline rendering. Pi still renders tables, links, and quotes, and the `/markdown` viewer keeps pi's styling. Originals in the session and model context stay unchanged.

The inline layout is applied by patching `Markdown.prototype.renderToken` from `@earendil-works/pi-tui` when the extension loads, scoped to assistant messages (the hook pi exposes only transforms source text). Only assistant text is affected; user messages, thinking blocks, and the `/markdown` viewer keep pi's styling. This is not a supported pi API and is validated against pi 1.8.x; the source-text transformer remains as a fallback and supplies the checkbox glyphs.

## Install

Use pi 1.8.0 or later for the latest upstream dependency fixes.

```sh
pi install npm:@pi-kode/markdown-renderer
```

To try a local checkout without installing it, run `pi -e ./markdown-renderer/index.ts` from the directory above the checkout.

| Command | What it previews |
| --- | --- |
| `/markdown` | The latest assistant message with text on the current session branch. |
| `/markdown paste` | Markdown entered or pasted into pi's editor. Cancel the editor to skip the preview. |
| `/markdown file` | The most recent successful recorded result for each Markdown path read on the current branch. |

Use the arrow keys or Page Up and Page Down to scroll, Home and End to jump, and Esc to return to the conversation. The viewer is terminal-only and opens between turns. It does not send previewed content to the model or write it to the transcript.

### File previews and permissions

Ask pi to read the file first, then run `/markdown file` and choose the path. The viewer recognizes direct `read` and `Read` calls for `.md`, `.markdown`, `.mdown`, and `.mkd` files (case-insensitive). A preview is a **snapshot**, not a fresh read: it may be partial, truncated, or stale. Failed and denied calls do not add snapshots. Results that aren't recorded as individual tool messages (such as nested calls inside codemode) are not available in the picker.

The display hook applies only to assistant replies and chains with other Markdown transformers. `/markdown` is the only command this extension registers. The viewer never opens a file or invokes a tool, so `@pi-kode/permissions` still governs file reads when installed. The permissions extension's plan review works alongside it independently.

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and release instructions.
