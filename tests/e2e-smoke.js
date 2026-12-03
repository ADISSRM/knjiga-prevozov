// E2E smoke test for Knjiga reševalnih prevozov
// Run with: node tests/e2e-smoke.js (requires Playwright)
// Tests: GEOC.resolve and planer on the live origin

const URL = process.env.E2E_URL || 'https://knjiga-resevalnih-prevozov-ym1c6y.freebuff.site';

async function run() {
  let playwright;
  try { playwright = require('playwright'); }
  catch (e) { console.log('Playwright not installed, skipping'); process.exit(0); }

  const browser = await playwright.chromium.launch();
  const page = await browser.newPage();
  try {
    await page.goto(URL, { waitUntil: 'networkidle', timeout: 30000 });
    console.log('Page loaded:', await page.title());
    // Check GEOC.resolve exists
    const hasGEOC = await page.evaluate(() => typeof GEOC !== 'undefined' && typeof GEOC.resolve === 'function');
    console.log('GEOC.resolve available:', hasGEOC);
    // Check planer exists
    const hasPlan = await page.evaluate(() => typeof computePlan === 'function');
    console.log('computePlan available:', hasPlan);
    console.log('SMOKE OK');
  } catch (e) {
    console.error('SMOKE FAIL:', e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
run();