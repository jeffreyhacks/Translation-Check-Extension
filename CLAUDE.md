# Notes for Claude

## Skills and plugins to use on every task in this project
These three are standing tools for this project, not optional extras. Use them on every task where they apply, without waiting to be asked.

### Graphify (skill `graphify`): find code through the graph, don't re-read the repo
- The knowledge graph of this codebase is in `graphify-out/`. **Start every task with a graphify query** (query, path, explain) to find which files and functions the change touches.
- Then open only those files (and only the parts you need). Don't list, grep or read the whole repo to "get oriented", and don't re-read files you already read earlier in the same session unless they changed.
- Skip `node_modules/`, `vendor/`, `firefox-build/`, `test-results/`, `playwright-report/` and the built root files (`content.js`, `background.js`, `pdfcheck.js`, `report.js`, `panel.html`): the source of truth is `src/`.
- After changing code, update the graph incrementally (not a full rebuild) so the next task starts from a current graph. Rebuild fully only if `graphify-out/` is missing or clearly out of date.

### Unslop (plugin `unslop`, skill `unslop:unslop`): every UI change
- Any change to what the user sees (popup, side panel, PDF/translation report, options, badges, copy on screen) goes through the unslop skill before it's called done: no AI-looking tells (gradients, glows, emoji labels, uneven spacing, generic copy).
- Keep the extension's existing look consistent across screens rather than restyling each one separately.

### Ponytail (plugin `ponytail`): smallest change that fully solves the task
- Load `ponytail:ponytail` (level: full) at the start of every coding task: writing, fixing, refactoring, choosing dependencies. Make the smallest change that fully solves it, touch only the files it needs, and keep the reply short enough to understand in one read.
- Before calling a change done, run `ponytail:ponytail-review` on it (alongside the Playwright check below, not instead of it).
- Anything deliberately deferred gets a `shortcut:` comment so `ponytail:ponytail-debt` can list it later.
- `ponytail:ponytail-audit` is for whole-repo audits, only when the user asks for one.

### Don't redo work that's already done
- While iterating on a fix, run only the tests that cover the change (e.g. `npx playwright test <file>`), not the full suites after every edit.
- Run the full `npm test` + `npm run e2e` once at the end, as the Playwright section below requires. That final check still always happens.

## Versioning
- The release line is **2.0.x**: 2.0.0, 2.0.1 and 2.0.2 are tagged, 2.0.3, 2.0.4, 2.0.5, 2.0.6, 2.0.7 and 2.0.8 are merged, and the current release is **2.0.9** (branch `update-v2.0.9`). Never use 2.1.x: `update-v2.1.5` is the name of a code branch, not a version.
- **Don't bump the version on your own.** New fixes go into the current release (2.0.9, branch `update-v2.0.9`), even after it has been merged: commit them on `update-v2.0.9` (if it was already merged, update that branch from `main` first). Start the next version (2.0.10) only when the user asks for a new release.
- Set the version in `manifest.json`, `package.json`, both `version` fields at the top of `package-lock.json`, and the README title.
- Branch: `update-v<version>`, built on the previous update branch. Commit title: `Release <version>: <summary>` for the commit that sets a new version; plain descriptive titles for later fixes in the same release.

## Workflow
- Update the local folder (`Downloads\translation-check` on the user's computer) first. Don't commit or push to GitHub until the user asks.
- After changing `src/`, run `npm test` (it rebuilds `content.js`, `background.js`, `pdfcheck.js`, `report.js` and `panel.html` first) and commit the built files too.
- `src/wordlists.js` is generated: run `npm run wordlists` and don't edit it by hand.

## Before calling any development work done (Playwright end-to-end check)
1. Run `npm test`, then `npm run e2e`. The second rebuilds and drives the built extension in real Chromium (`test/playwright/`).
2. If anything fails, read `playwright-report/summary.md`, then the failing test's screenshot, trace and `error-context.md` in `test-results/`. Fix the cause in `src/` (or in the test if the test itself is wrong; say which and why). Never delete, skip or loosen a test just to get green. Re-run both suites until they pass.
3. A test marked flaky (passed only on retry) counts as a problem to look into, not a pass.
4. Every new feature or bug fix gets a Playwright test in `test/playwright/` that would have failed before the change. Add a test page to `test/e2e/site/` if needed.
5. Finish by sharing the result with the user: paste the contents of `playwright-report/summary.md`, list what failed along the way and how it was fixed, and mention that `npm run e2e:report` opens the full HTML report.
- First time on a machine: `npm install`, then `npm run e2e:install` (downloads Playwright's Chromium). Set `CHROME=<path>` to use another Chromium build, `TC_HEADED=1` to watch the browser.
