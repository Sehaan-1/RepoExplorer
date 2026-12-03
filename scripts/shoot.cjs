// Screenshot harness: captures the Horizon reskin across themes and routes
// against the dev server with mocked GitHub fixtures.
const { launchHorizonBrowser, mockGithubApi } = require('./lib-browser.cjs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const PORT = Number(new URL(BASE).port || 5173);
const OUT = process.env.OUT_DIR || '/tmp/shots';
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await launchHorizonBrowser();
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await mockGithubApi(page, PORT);
  const shot = name => page.screenshot({ path: `${OUT}/${name}.png` });

  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await wait(1200);
  await shot('01-home-dark');

  const input = await page.waitForSelector('input[placeholder*="microsoft"]', { timeout: 30000 });
  await input.type('acme-org', { delay: 50 });
  await page.keyboard.press('Enter');
  await wait(300);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim().toUpperCase() === 'EXPLORE');
    if (!btn) throw new Error('EXPLORE button not found');
    btn.click();
  });
  await page.waitForFunction(() => location.pathname === '/overview', { timeout: 30000 });
  await wait(2000);
  await shot('02-overview-dark');

  await page.goto(`${BASE}/repositories`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.textContent.includes('core-engine'), { timeout: 30000 });
  await wait(1000);
  await shot('03-repositories-dark');

  await page.goto(`${BASE}/network`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('svg rect', { timeout: 30000 });
  await wait(3000);
  await shot('04-network-dark');

  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(b => (b.getAttribute('title') || '').includes('Switch to light'));
    if (!btn) throw new Error('theme toggle not found');
    btn.click();
  });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', { timeout: 10000 });
  await wait(800);
  await shot('05-network-light');

  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });
  await wait(1200);
  await shot('06-home-light');

  await page.goto(`${BASE}/overview`, { waitUntil: 'domcontentloaded' });
  await wait(2000);
  await shot('07-overview-light');

  await browser.close();
  console.log('shots done ->', OUT);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });