# Contributing to @pi-kode/markdown-renderer

Use Node.js 24 and npm. Like the sibling pi extensions, this package loads TypeScript directly and does not commit a lockfile.

```sh
npm install --no-package-lock --ignore-scripts
npm test
npm run typecheck
npm pack --dry-run
```

`index.ts` registers `/markdown` and the assistant-only Markdown transformer in `lib/style.ts`. `lib/sources.ts` extracts previewable content from the current branch, and `lib/viewer.ts` renders the temporary terminal view. Keep both surfaces display-only: do not read files, call tools, add to session history, or change global UI settings.

## Releasing

The [Publish workflow](.github/workflows/publish.yaml) follows the sibling packages. It validates `vX.X.X-release` against the package version and `@pi-kode` scope, runs tests and typechecking on Node 24, then publishes publicly with npm provenance. The publish job uses the `npm-publish` environment and npm Trusted Publishing (no npm token).

### First publish (bootstrap)

The package starts at `0.0.0` so it can be created on npm before configuring Trusted Publishing. Authenticate with an npm account that can publish to the `@pi-kode` scope, then publish locally:

```sh
npm login
npm whoami
npm publish --access public
```

This runs tests and typechecking through `prepublishOnly`. The bootstrap publish does not use provenance; subsequent GitHub Actions releases do.

### Subsequent releases

After the bootstrap publish, configure the GitHub `npm-publish` environment with the required reviewers and configure npm Trusted Publishing in the package settings for `pi-kode/markdown-renderer`, workflow filename `publish.yaml`, and environment `npm-publish`. Bump `package.json` to the next version on the default branch, push a matching annotated tag (for example `v0.1.0-release`), and approve the environment deployment when prompted. Do not tag `v0.0.0-release` after publishing locally: npm versions cannot be republished.
