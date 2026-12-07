# @pi-kode/markdown-renderer

Open a scrollable, themed Markdown preview inside pi's terminal UI. The viewer uses pi's native Markdown renderer for headings, lists, tables, links, and fenced code. It does not open a browser, fetch images, or require another extension.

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

The viewer registers only `/markdown`. It never opens a file or invokes a tool, so `@pi-kode/permissions` still governs file reads when installed. It can coexist with the rendered `ExitPlanMode` review and does not change chat rendering or any other extension's tools and commands.

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and release instructions.
