# Notes for Claude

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
