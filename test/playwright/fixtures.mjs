// Shared Playwright fixtures: a real Chromium with the built extension loaded, and helpers that drive the real popup.
import { test as base, expect, chromium } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BASE = `http://127.0.0.1:${process.env.TC_PORT || 8792}`;

// The files the extension ships with (same list as scripts/firefox.mjs).
const FILES = ['manifest.json', 'background.js', 'content.js', 'pdfcheck.js', 'learn.js', 'report.js', 'popup.html', 'popup.css', 'popup.js', 'panel.html'];
const DIRS = ['icons', 'vendor'];

// Test copy of the extension. The ONLY change: host permission for the local test server, which stands in for the
// user's toolbar click ("activeTab"); a headless browser can't click the toolbar.
function makeExtensionCopy() {
  const missing = FILES.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  if (missing.length) throw new Error(`Built files missing: ${missing.join(', ')}. Run "npm run build" first.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-ext-'));
  for (const f of FILES) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  for (const d of DIRS) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  m.host_permissions = ['http://127.0.0.1/*'];
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(m, null, 2));
  return dir;
}

// The popup normally asks Chrome for "the active tab". Opened as a plain tab it would find itself, so point it at the test page.
const INIT = (target) => `
  window.__T = ${JSON.stringify(target)};
  const _q = chrome.tabs.query.bind(chrome.tabs);
  chrome.tabs.query = async (q) => (q && q.active && q.currentWindow) ? (await _q({})).filter((x) => x.url && x.url.startsWith(window.__T)) : _q(q);
`;

async function launch(extDir) {
  const headed = !!process.env.TC_HEADED;
  const args = [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`];
  const opts = { viewport: { width: 1100, height: 760 }, acceptDownloads: true };
  if (process.env.CHROME) Object.assign(opts, { executablePath: process.env.CHROME, headless: false, args: headed ? args : ['--headless=new', ...args] });
  else Object.assign(opts, { channel: 'chromium', headless: !headed, args });
  // Chromium occasionally starts without the extension: relaunch rather than fail.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'tc-profile-')), opts);
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 }).catch(() => null);
    if (sw) return { ctx, sw };
    await ctx.close();
  }
  throw new Error('The extension never started (no service worker). Check that background.js builds and loads.');
}

export const test = base.extend({
  extDir: [async ({}, use) => { await use(makeExtensionCopy()); }, { scope: 'worker' }],

  // a fresh browser profile per test, so settings and ignore lists never leak between tests
  ext: async ({ extDir }, use) => {
    const { ctx, sw } = await launch(extDir);
    await use({ ctx, sw, id: sw.url().split('/')[2] });
    await ctx.close();
  },

  // Opens a test page from test/e2e/site in a tab.
  openSite: async ({ ext }, use) => {
    await use(async (file) => { const p = await ext.ctx.newPage(); await p.goto(`${BASE}/${file}`); await p.bringToFront(); return p; });
  },

  // Opens the real popup (or side panel) for a test page. Any uncaught error on it fails the test.
  openPopup: async ({ ext }, use, testInfo) => {
    const errors = [];
    const logs = [];
    await use(async (file, page = 'popup.html') => {
      const p = await ext.ctx.newPage();
      p.on('pageerror', (e) => errors.push(`${page}: ${e.message}`));
      p.on('console', (m) => { if (m.type() === 'error') logs.push(`${page}: ${m.text()}`); });
      await p.addInitScript(INIT(`${BASE}/${file}`));
      await p.goto(`chrome-extension://${ext.id}/${page}`);
      await p.waitForSelector('#langInput');
      return p;
    });
    if (logs.length) await testInfo.attach('console errors', { body: logs.join('\n'), contentType: 'text/plain' });
    expect(errors, 'uncaught JavaScript errors in the popup').toEqual([]);
  },
});

// ---------- helpers that drive the popup like a user ----------
export async function runCheck(pop, timeout = 90000) {
  await pop.click('#scan');
  await pop.waitForTimeout(400); // the button disables while the check runs
  await expect(pop.locator('#scan')).toBeEnabled({ timeout });
}
const QUERY = { en: 'english', de: 'deutsch', auto: 'own', es: 'espanol' };
export async function setLang(pop, v) { // the real picker: click, type, Enter
  await pop.click('#langInput'); await pop.fill('#langInput', QUERY[v] || v); await pop.keyboard.press('Enter'); await pop.waitForTimeout(300);
}
export const chips = (pop) => pop.$$eval('#chips .chip', (els) => els.map((e) => e.textContent));
export const rows = (pop) => pop.$$eval('#list li', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')));
export { expect };
