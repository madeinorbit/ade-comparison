# Agent instructions

Read this file before changing anything in this repository. It covers how to commit and push. What counts as good research is in [research/AGENTS.md](research/AGENTS.md); read that before touching `research/`. How the site builds and deploys is in [docs/development.md](docs/development.md).

## Pushing to main deploys the site

Every push to `main` runs `.github/workflows/deploy.yml`, which checks, builds and deploys https://adecomparison.com. If any check fails, nothing deploys, and later pushes from anyone stay blocked until main passes again. A commit that fails CI on main blocks everyone, so prevent it before pushing.

## Commit everything the generated files were built from

`data/`, `research/notes/review.json` and parts of `research/registry.json` and `research/screenshots/manifest.json` are generated or shared. CI rebuilds them from the files in the commit and fails if they differ. A rebuild on your machine reads every file on disk, committed or not. So:

- Review each product separately. Combine related, independently reviewed changes into one release batch. Keep a per-product record of sources, decisions, changed claims and mappings. A single correction can ship alone.
- Run `git status` before integration. Begin with clean catalog inputs and outputs. Apply only the reviewed profiles, mappings, registry entries and any reviewed screenshots, manifest and media changes for the batch.
- Run `npm run data:batch -- <id> <id> ...` once for all changed IDs. This regenerates `data/` and `research/notes/review.json` together. Never hand-edit generated files. Stop on unrelated changes and resolve ownership before continuing.
- Review the reported paths and diff. Commit the entire batch's inputs and generated outputs together. Keep unrelated work out. Verify the final commit once before pushing.

## Research packets and one integration checkout

Follow [docs/research-workflow.md](docs/research-workflow.md). Research and review use the existing catalog read-only and write small, separately owned packets outside the checkout. They do not need their own project worktrees, full repository copies, dependency installs or generated site data. Share pinned source downloads through one bounded cache.

Research in small groups. Several completed groups can share a release. One writer uses one integration worktree for canonical inputs, media and generated files. Never run overlapping builders. Reuse that workspace after publication and cleanup. Rebase onto `main` before final verification. If the commit changes, verify the new tip.

## Verify a clean checkout before every push

```sh
npm run verify
```

`npm run verify` checks out the commit you are about to push into a throwaway worktree and runs the deploy checks there: `data:check`, `research:validate`, `test:research`, `build` and `test`. Files that exist only in your working tree are absent, exactly as in CI. Push only when it ends with `verify passed`. Passing checks in your own working tree are not enough.

## After pushing, watch the deploy

Check the run: `gh run list --workflow deploy.yml -L 1`, then `gh run watch <id> --exit-status`. If it fails, fix it at once or revert your commit (`git revert <sha>` and push). Do not leave main red.

## Commit messages

Say what changed and why in the subject. Name the product for a single correction. For a batch, describe the shared change and list the product IDs in the commit body. Keep any trailers your tooling requires.
