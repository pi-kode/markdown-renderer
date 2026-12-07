# Contributing to @pi-kode/markdown-renderer

Use Node.js 24 and npm. Like the sibling pi extensions, this package loads TypeScript directly and does not commit a lockfile.

```sh
npm install --no-package-lock --ignore-scripts
npm test
npm run typecheck
npm pack --dry-run
```

`index.ts` registers `/markdown`, `lib/sources.ts` extracts previewable content from the current branch, and `lib/viewer.ts` renders the temporary terminal view. Keep the viewer display-only: do not read files, call tools, add to session history, or change global UI settings.

## Releasing

The [Publish workflow](.github/workflows/publish.yaml) follows the sibling packages. It validates `vX.X.X-release` against the package version and `@pi-kode` scope, runs tests and typechecking on Node 24, then publishes publicly with npm provenance. The publish job uses the `npm-publish` environment and npm Trusted Publishing (no npm token).

Before the first release, configure the GitHub `npm-publish` environment with the required reviewers and configure npm Trusted Publishing for `pi-kode/markdown-renderer`, workflow filename `publish.yaml`, and environment `npm-publish`. Once `package.json` has the intended version on the default branch, push a matching annotated tag (for example `v0.1.0-release`) and approve the environment deployment when prompted.
