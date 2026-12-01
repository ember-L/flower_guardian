import { chromium } from 'playwright';
const EXEC = '/Users/ember/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const browser = await chromium.launch({ executablePath: EXEC });
const suites = ['smoke', 'a11y', 'drawer', 'motion'];
const failed = [];
for (const name of suites) {
  const t = Date.now();
  try {
    const mod = await import('./qa/' + name + '.mjs');
    await mod.run(browser);
    console.log('qa: ' + name + ' ok (' + (Date.now() - t) + 'ms)');
  } catch (e) {
    failed.push(name);
    console.error('qa: ' + name + ' FAILED\n' + (e.stack || e));
  }
}
await browser.close();
console.log(failed.length ? 'FAILURES: ' + failed.join(',') : 'ALL SUITES PASSED');
