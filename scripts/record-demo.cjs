// Records the README demo walkthrough GIF against the dev/preview server.
//
// Flow (mirrors e2e/repoexplorer.spec.js, mocked GitHub fixtures):
//   S1 home hero -> load org -> overview charts
//   S2 repositories virtualized table + live filter
//   S3 D3 contributor network settling
//   S4 toggle to the Horizon paper (light) theme
//
// Each segment runs in a fresh browser session: on this sandbox's software
// rasterizer, capture cadence degrades badly once a heavy page (the D3
// network) has been visited in a session, so segments are recorded separately
// and stitched on a shared clock. Capture is a concurrent JPEG screenshot
// loop (JPEG encodes ~10x faster than PNG here); per-frame GIF delays come
// from wall-clock timestamps, so static holds become single long-delay frames.
//
// The browser binary comes from @sparticuz/chromium (see scripts/lib-browser.cjs)
// because this sandbox has no access to the Playwright/Puppeteer browser CDNs.
//
// Usage: node scripts/record-demo.cjs [baseUrl] [outFile]
const fs = require('node:fs');
const { launchHorizonBrowser, mockGithubApi } = require('./lib-browser.cjs');
const { GIFEncoder, quantize, applyPalette } = require('gifenc');
const jpeg = require('jpeg-js');

const BASE = process.argv[2] || 'http://127.0.0.1:5173';
const OUT = process.argv[3] || '/tmp/demo-walkthrough.gif';
const PORT = Number(new URL(BASE).port || 5173);
const MAX_MB = Number(process.env.MAX_MB || 13);
const VIEWPORT = { width: 1200, height: 750, deviceScaleFactor: 1 };
const wait = ms => new Promise(r => setTimeout(r, ms));

async function smoothScroll(page, to, steps = 22) {
  await page.evaluate(async (target, n) => {
    const from = window.scrollY;
    const dist = target - from;
    for (let i = 1; i <= n; i++) {
      window.scrollTo(0, from + (dist * i) / n);
      await new Promise(r => setTimeout(r, 38));
    }
  }, to, steps);
}

async function clickText(page, selector, text) {
  const ok = await page.evaluate(
    (sel, txt) => {
      const el = [...document.querySelectorAll(sel)].find(
        e => e.textContent.trim().toLowerCase() === txt.toLowerCase()
      );
      if (!el) return false;
      el.click();
      return true;
    },
    selector,
    text
  );
  if (!ok) throw new Error(`No ${selector} matching "${text}"`);
}

// Boots a fresh session, mocks GitHub, and returns page + capture controls.
async function newSession() {
  const browser = await launchHorizonBrowser();
  const page = await browser.newPage();
  await page.setViewport(VIEWPORT);
  await mockGithubApi(page, PORT);

  const frames = [];
  let capturing = false;
  let loop = null;
  const startCapture = () => {
    capturing = true;
    loop = (async () => {
      while (capturing) {
        const t = Date.now();
        try {
          const buf = await page.screenshot({ type: 'jpeg', quality: 70 });
          frames.push({ buf, t });
        } catch {
          /* mid-navigation; skip */
        }
      }
    })();
  };
  const stopCapture = async () => {
    capturing = false;
    await loop;
    await browser.close();
    return frames;
  };
  return { page, startCapture, stopCapture };
}

// Types an org and lands on /overview, shared by every segment.
async function loadOrg(page) {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('input[placeholder*="microsoft"]', { timeout: 30000 });
  const input = await page.$('input[placeholder*="microsoft"]');
  await input.type('acme-org', { delay: 60 });
  await page.keyboard.press('Enter');
  await wait(300);
  await clickText(page, 'button', 'EXPLORE');
  await page.waitForFunction(() => location.pathname === '/overview', { timeout: 30000 });
  await wait(1500);
}

function encodeGif(frames, stride) {
  const kept = [];
  let prev = null;
  for (const f of frames) {
    if (prev && f.buf.equals(prev)) continue;
    prev = f.buf;
    kept.push(f);
  }
  const used = kept.filter((_, i) => i % stride === 0);
  if (!used.length) throw new Error('no frames captured');

  const gif = GIFEncoder();
  used.forEach((f, i) => {
    const nextT = used[i + 1] ? used[i + 1].t : f.t + 0.9;
    let delay = Math.max(40, Math.min(2500, Math.round((nextT - f.t) * 1000)));
    if (stride > 1) delay = Math.min(2500, delay * stride);
    const { data, width, height } = jpeg.decode(f.buf, { useTArray: true, maxMemoryUsageInMB: 512 });
    const palette = quantize(data, 256, { format: 'rgb565' });
    const index = applyPalette(data, palette, 'rgb565');
    gif.writeFrame(index, width, height, {
      palette,
      delay,
      repeat: i === 0 ? 0 : undefined,
    });
  });
  gif.finish();
  return Buffer.from(gif.bytes());
}

(async () => {
  const all = [];
  const addSegment = frames => {
    if (!frames.length) return;
    // Stitch on a shared clock: start each segment 250ms after the last frame.
    const offset = all.length ? all[all.length - 1].t + 250 - frames[0].t : 0;
    for (const f of frames) all.push({ buf: f.buf, t: f.t + offset });
    console.log(`segment +${frames.length} frames (offset ${Math.round(offset)}ms)`);
  };

  // S1 — landing hero, org load, overview charts
  {
    const { page, startCapture, stopCapture } = await newSession();
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('input[placeholder*="microsoft"]', { timeout: 30000 });
    await wait(1400);
    startCapture();
    await wait(900);
    const input = await page.$('input[placeholder*="microsoft"]');
    await input.type('acme-org', { delay: 95 });
    await page.keyboard.press('Enter');
    await wait(500);
    await clickText(page, 'button', 'EXPLORE');
    await page.waitForFunction(() => location.pathname === '/overview', { timeout: 30000 });
    await wait(2200);
    await smoothScroll(page, 430);
    await wait(500);
    await smoothScroll(page, 0);
    await wait(700);
    addSegment(await stopCapture());
  }

  // S2 — repositories: virtualized table + live filter
  {
    const { page, startCapture, stopCapture } = await newSession();
    await loadOrg(page);
    startCapture();
    await clickText(page, 'a', 'Repositories');
    await page.waitForFunction(() => document.body.textContent.includes('core-engine'), { timeout: 30000 });
    await wait(900);
    const filter = await page.$('input[placeholder*="Filter by repository"]');
    if (filter) await filter.type('web', { delay: 110 });
    await wait(1300);
    addSegment(await stopCapture());
  }

  // S3 — D3 contributor network settling
  {
    const { page, startCapture, stopCapture } = await newSession();
    await loadOrg(page);
    await clickText(page, 'a', 'Network');
    await page.waitForSelector('svg rect', { timeout: 30000 });
    await wait(600);
    startCapture();
    await smoothScroll(page, 320, 14);
    await wait(5000);
    addSegment(await stopCapture());
  }

  // S4 — paper (light) theme payoff on the overview
  {
    const { page, startCapture, stopCapture } = await newSession();
    await loadOrg(page);
    startCapture();
    await wait(700);
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find(b =>
        (b.getAttribute('title') || '').includes('Switch to light')
      );
      if (!btn) throw new Error('theme toggle not found');
      btn.click();
    });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', { timeout: 10000 });
    await wait(3200);
    await smoothScroll(page, 380, 16);
    await wait(900);
    addSegment(await stopCapture());
  }

  console.log(`total ${all.length} frames`);
  [0.05, 0.3, 0.55, 0.8, 0.95].forEach((f, k) => {
    const i = Math.min(all.length - 1, Math.floor(all.length * f));
    if (all[i]) fs.writeFileSync(`/tmp/qa-${k}.jpg`, all[i].buf);
  });

  let buffer = null;
  for (const stride of [1, 2, 3]) {
    buffer = encodeGif(all, stride);
    const mb = buffer.length / 1024 / 1024;
    console.log(`stride ${stride}: ${mb.toFixed(2)} MB`);
    if (mb <= MAX_MB) break;
  }
  fs.writeFileSync(OUT, buffer);
  console.log('wrote', OUT, `${(buffer.length / 1024 / 1024).toFixed(2)} MB`);
})().catch(e => {
  console.error('FATAL', e.message);
  process.exit(1);
});