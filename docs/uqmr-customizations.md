# UQMR customization registry

English | [中文](uqmr-customizations.zh.md)

This registry records every deliberate fork-only change relative to upstream [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), together with the rules that keep upstream syncs cheap. Before syncing, read the workflow below; after syncing, re-check every entry against the incoming upstream diff.

## Registry

Three protection classes, strongest first:

### 1. Brand-locked files (`merge=ours` in [.gitattributes](../.gitattributes))

Wholly rewritten by this fork; a merge keeps the UQMR version on conflict automatically.

| File | Reason |
|---|---|
| `README.md`, `README.zh.md` | Rewritten for UQMR identity, source-only quick start, attribution |
| `CONTRIBUTING.md`, `CONTRIBUTING.zh.md` | Rewritten: fork/upstream contribution split |
| `apps/web/public/favicon.svg` | Dolphin mark replaces the upstream whale |

### 2. Brand strings inside functional files (protected line-wise by `git merge -X ours`)

These files carry upstream function, so they are deliberately NOT locked; syncs flow upstream fixes in and only conflicting lines keep the UQMR version. Re-check each after a sync:

| File | UQMR content |
|---|---|
| `apps/web/index.html` | `<title>UQMR</title>`, favicon/apple-touch-icon links |
| `apps/web/public/manifest.webmanifest` | `name`/`short_name` UQMR, icon entries |
| `apps/cli/src/args.ts` | CLI description line |
| `packages/core/system-prompt/src/index.ts` | Agent identity sentence |
| `packages/client/ui-settings-models/src/onboarding-copy.ts` | Welcome notice copy (zh/en) and `WELCOME_NOTICE_VERSION` |
| `apps/web/tests/pwa-manifest.e2e.ts`, `apps/web/tests/smoke-real.e2e.ts`, `apps/web/tests/assembled-boot.ts`, `packages/core/system-prompt/tests/system-prompt.spec.ts`, `packages/core/agent-loop/tests/loop.spec.ts`, `packages/client/ui-settings-models/tests/welcome-notice.client.spec.tsx` | Brand-coupled test assertions |

### 3. Fork-only additions (cannot conflict)

| File | Purpose |
|---|---|
| `apps/web/public/favicon.ico`, `favicon-32.png`, `favicon-192.png`, `favicon-512.png`, `apple-touch-icon.png` | Dolphin icon set |
| `branding/UQMRHarness.png` | Square-canvas source logo |
| `packages/client/ui-theme/src/styles/uqmr-overrides.css` | Brand token overrides, loaded last by the shell base sheet |
| `docs/uqmr-customizations.md`, `docs/uqmr-customizations.zh.md` | This registry |

## Commands and data directories

- `apps/cli/src/uqmr.ts` maps nonblank inherited `UQMR_*` options to upstream settings. The `uqmr` command and the compatibility alias `dsh` share a launcher. Desktop packages launch from `resources/uqmr-runtime`.
- `packages/util/home-paths` checks explicit configuration, `UQMR_HOME`, `DSH_HOME`, then `~/.uqmr`. Project skills prefer `.uqmr/skills` and still read `.dsh/skills`. Shell tools expose both managed prefixes. Child processes filter inherited values of both.
- Web and desktop startup copy the two old paper plugin directories into `plugin-data/uqmr-paper-watch` and `plugin-data/uqmr-paper-management` when their respective destinations are absent. The launcher first checks old names in the active home. The default home also checks `~/.dsh/plugin-data`. Originals stay in place and links are skipped. Explicit PDF and watch file paths still apply.
- Preserve `@deepseek-ai/dsh-*` package names, `dsh.client` and `dsh.profile` manifests, protocol fields and storage keys during upstream syncs. Check CLI help, shell environment filtering and `apps/cli/tests/uqmr.spec.ts`.

## UI customization rules

1. **Re-skin at the token layer.** Edit `packages/client/ui-theme/src/styles/uqmr-overrides.css` (templates inside). The token sheets bind on `body` (light) and `body[data-ds-dark-theme]` (dark) — overrides must target both selectors; `:root` loses to the dark-theme specificity. CSS Modules class names are hashed and cannot be targeted from there.
2. **Add, do not modify.** New files never conflict with upstream merges.
3. **Register every takeover.** Editing an upstream component's `*.module.css` in place is a takeover: add it to this registry, and if the fork wholly owns the file, lock it with `merge=ours` in `.gitattributes` (template comment included there).
4. **Bump `WELCOME_NOTICE_VERSION`** whenever onboarding copy changes, so clients re-render the notice.

## Upstream sync workflow

```sh
git fetch upstream
git merge -X ours upstream/master
pnpm run build && pnpm run test
git push origin master
```

- `-X ours` keeps the UQMR version on conflicting lines only; non-conflicting upstream fixes flow in.
- Blind spot: if upstream refactors the code around a brand string, re-apply the string manually after the merge. Run the build and visually inspect the UI afterward.
- A first `pnpm install` in a checkout registers the worktree-local Lefthook hooks and the `dsh-translation-pairing` merge driver.
- For large upstream version jumps, read the upstream release notes first and review each registry entry against the diff.
- Never use GitHub's Sync fork "Discard commits" action or `git reset --hard upstream/master`; they discard the fork's commits.

## Change log

- 2026-12-10: Initial registry. Branding `987286b`, docs rebrand `09904a7`, merge policy `8458020`, overrides sheet mount (this change).
