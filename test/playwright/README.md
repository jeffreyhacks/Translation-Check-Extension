# Playwright end-to-end tests

    npm install
    npm run e2e:install   # once per machine: downloads Playwright's Chromium
    npm run e2e           # builds, then tests the built extension in real Chromium
    npm run e2e:report    # opens the HTML report (screenshots, traces of failures)

Each test starts a fresh Chromium profile with the built extension loaded, serves the pages in `test/e2e/site/` on
`http://127.0.0.1:8792`, and drives the real popup or side panel: service worker, content script, CLD3 WebAssembly,
CSS highlights, live updates, the pdf.js worker, and the CSV and HTML exports. An uncaught JavaScript error on the
popup fails the test that caused it.

The test copy of the extension adds just one thing: a host permission for the local server. It stands in for the
toolbar click (`activeTab`), which a headless browser can't make.

Output (git-ignored):
- `playwright-report/summary.md`: a short pass/fail summary to share
- `playwright-report/index.html`: the full report
- `playwright-report/results.json`: machine-readable results
- `test-results/`: screenshots, traces and error context for failed tests

Options: `CHROME=/path/to/chrome` uses another Chromium build. `TC_HEADED=1` shows the browser. `TC_WORKERS=1` runs
one test at a time. `TC_PORT` changes the server port. `npx playwright test -g "PDF"` runs only the matching tests.

The older Python scripts in `test/e2e/` still work and cover more specialised checks (contrast, snapshots, ghost
highlights). New end-to-end tests go here.
