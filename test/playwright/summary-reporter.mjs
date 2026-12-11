// Writes playwright-report/summary.md: a short, shareable result of the end-to-end run
// (counts, every failure with its first error line, flaky tests), next to the full HTML report.
import fs from 'fs';
import path from 'path';

export default class SummaryReporter {
  constructor(opts = {}) { this.out = opts.outputFile || 'playwright-report/summary.md'; this.tests = []; }
  onBegin(config, suite) { this.start = Date.now(); this.total = suite.allTests().length; }
  onTestEnd(test, result) { this.tests.push({ test, result }); }
  async onEnd(result) {
    const last = new Map();
    for (const t of this.tests) last.set(t.test.id, t); // the final attempt decides
    const all = [...last.values()];
    const name = (t) => t.test.titlePath().filter(Boolean).slice(1).join(' › ');
    const outcome = (t) => t.test.outcome(); // expected | unexpected | flaky | skipped
    const passed = all.filter((t) => outcome(t) === 'expected');
    const failed = all.filter((t) => outcome(t) === 'unexpected');
    const flaky = all.filter((t) => outcome(t) === 'flaky');
    const skipped = all.filter((t) => outcome(t) === 'skipped');
    const firstLine = (t) => ((t.result.errors[0] && (t.result.errors[0].message || t.result.errors[0].value)) || '').replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 3).join(' / ');
    const version = (() => { try { return JSON.parse(fs.readFileSync('manifest.json', 'utf8')).version; } catch { return '?'; } })();
    const lines = [
      `# Translation Check ${version} – end-to-end test report`,
      '',
      `${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC · ${Math.round((Date.now() - this.start) / 1000)} s · overall: **${failed.length ? 'FAILED' : 'PASSED'}**`,
      '',
      `| Passed | Failed | Flaky | Skipped |`,
      `|---|---|---|---|`,
      `| ${passed.length} | ${failed.length} | ${flaky.length} | ${skipped.length} |`,
      '',
    ];
    if (failed.length) {
      lines.push('## Failures', '');
      for (const t of failed) lines.push(`- **${name(t)}** (${path.basename(t.test.location.file)}:${t.test.location.line})`, `  - ${firstLine(t)}`);
      lines.push('');
    }
    if (flaky.length) {
      lines.push('## Flaky (passed on retry)', '');
      for (const t of flaky) lines.push(`- ${name(t)}`);
      lines.push('');
    }
    lines.push('## All tests', '');
    for (const t of all) lines.push(`- ${{ expected: '✅', unexpected: '❌', flaky: '⚠️', skipped: '⏭️' }[outcome(t)]} ${name(t)}`);
    lines.push('', 'Full report with screenshots and traces: `npm run e2e:report`', '');
    fs.mkdirSync(path.dirname(this.out), { recursive: true });
    fs.writeFileSync(this.out, lines.join('\n'));
    console.log(`\nSummary: ${this.out}`);
  }
}
