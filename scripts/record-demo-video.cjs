// Records a polished, human-paced product tour of RepoExplorer as an MP4.
//
// Unlike scripts/record-demo.cjs (a fast GIF), this recorder is deliberately
// slow and deliberate: a visible cursor glides along eased bezier paths, typing
// has human rhythm, scrolling is smooth, and each page is given time to breathe.
//
// Capture is deterministic stop-motion: after every visual change we take one
// high-quality JPEG and assign it an explicit duration. This avoids the severe
// capture-cadence collapse that a realtime screenshot loop suffers once the D3
// network has been rendered (see scripts/record-demo.cjs), and it lets the
// encoder produce a constant 30 fps H.264 file with no dropped frames.
//
// Each chapter runs in a fresh browser session so heavy pages never degrade
// later captures. Chapters are stitched on a shared timeline with hard cuts
// that match page state and cursor position.
//
// Usage: node scripts/record-demo-video.cjs [outFile]
//   env: BASE_URL, FPS, CRF, WIDTH, HEIGHT, FRAME_DIR

const fs = require('node:fs');
const path = require('node:path');
const { execSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { launchHorizonBrowser } = require('./lib-browser.cjs');
const { installDemoMocks } = require('./demo-fixtures.cjs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const PORT = Number(new URL(BASE).port || 5173);
const OUT = process.argv[2] || path.join(__dirname, '..', 'docs', 'demo-walkthrough.mp4');
const FPS = Number(process.env.FPS || 30);
const CRF = Number(process.env.CRF || 16);
const WIDTH = Number(process.env.WIDTH || 1600);
const HEIGHT = Number(process.env.HEIGHT || 1000);
const FRAME_DIR = process.env.FRAME_DIR || '/tmp/repoexplorer-video-frames';
const wait = ms => new Promise(r => setTimeout(r, ms));

// Seeded RNG keeps the human jitter identical between takes.
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(0x5eed1234);
const rand = (a, b) => a + rng() * (b - a);

// ---------------------------------------------------------------------------
// Visible cursor overlay
// ---------------------------------------------------------------------------
const CURSOR_OVERLAY = () => {
  const style = document.createElement('style');
  style.textContent = `
    #human-cursor {
      position: fixed; left: 0; top: 0; width: 28px; height: 28px;
      z-index: 2147483647; pointer-events: none;
      transform: translate3d(-100px, -100px, 0); will-change: transform;
      filter: drop-shadow(0 2px 3px rgba(0,0,0,.45));
    }
    .human-click-ripple {
      position: fixed; z-index: 2147483646; pointer-events: none;
      width: 16px; height: 16px; border-radius: 50%;
      border: 2px solid rgba(47,143,216,.95);
      transform: translate(-50%, -50%);
      animation: human-ripple .55s cubic-bezier(.2,.7,.3,1) forwards;
    }
    @keyframes human-ripple {
      0% { opacity: .95; width: 14px; height: 14px; }
      100% { opacity: 0; width: 62px; height: 62px; border-width: 1px; }
    }
  `;
  const cursor = document.createElement('div');
  cursor.id = 'human-cursor';
  cursor.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M4 2 L4 19 L8.7 15.3 L11.7 21.6 L14.7 20.3 L11.8 14.2 L18.4 13.6 Z" ' +
    'fill="#0B0F17" stroke="#F6F1E4" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  const mount = () => {
    document.documentElement.appendChild(style);
    (document.body || document.documentElement).appendChild(cursor);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  window.addEventListener('mousemove', e => {
    cursor.style.transform = `translate3d(${e.clientX - 4}px, ${e.clientY - 2}px, 0)`;
  }, true);
  window.addEventListener('mousedown', e => {
    const ring = document.createElement('div');
    ring.className = 'human-click-ripple';
    ring.style.left = `${e.clientX}px`;
    ring.style.top = `${e.clientY}px`;
    (document.body || document.documentElement).appendChild(ring);
    setTimeout(() => ring.remove(), 700);
  }, true);
};

// ---------------------------------------------------------------------------
// Deterministic frame recorder
// ---------------------------------------------------------------------------
class FrameRecorder {
  constructor(dir) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    this.dir = dir;
    this.frames = [];
  }

  async capture(page, durationMs) {
    const duration = Math.max(20, Math.round(durationMs));
    let buf;
    try {
      buf = await page.screenshot({ type: 'jpeg', quality: 92, captureBeyondViewport: false });
    } catch {
      await wait(120);
      buf = await page.screenshot({ type: 'jpeg', quality: 92, captureBeyondViewport: false });
    }
    const file = path.join(this.dir, `f-${String(this.frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, buf);
    this.frames.push({ file, duration });
  }

  hold(durationMs) {
    if (!this.frames.length) throw new Error('hold() before first capture');
    this.frames[this.frames.length - 1].duration += Math.round(durationMs);
  }
}

// ---------------------------------------------------------------------------
// Human input helpers
// ---------------------------------------------------------------------------
async function centerOf(page, selector, text, exact = false) {
  const point = await page.evaluate((sel, txt, ex) => {
    const els = [...document.querySelectorAll(sel)];
    const el = txt
      ? els.find(e => ex ? e.textContent.trim().toLowerCase() === txt.toLowerCase() : e.textContent.toLowerCase().includes(txt.toLowerCase()))
      : els[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, selector, text, exact);
  if (!point) throw new Error(`element not found: ${selector} ${text || ''}`);
  return point;
}

function createHuman(page, rec) {
  const human = {
    pos: { x: 70, y: 130 },

    async setPosition(x, y) {
      this.pos = { x, y };
      await page.mouse.move(x, y);
      await wait(120);
    },

    async moveTo(x, y, options = {}) {
      const from = { ...this.pos };
      const dx = x - from.x;
      const dy = y - from.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) return;
      const duration = options.duration || Math.min(1050, Math.max(340, dist * 1.05));
      const steps = Math.max(7, Math.round(duration / 33));
      const bend = (rng() - 0.5) * Math.min(150, dist * 0.38);
      const nx = -dy / (dist || 1);
      const ny = dx / (dist || 1);
      const cx = (from.x + x) / 2 + nx * bend;
      const cy = (from.y + y) / 2 + ny * bend;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const px = (1 - e) * (1 - e) * from.x + 2 * (1 - e) * e * cx + e * e * x;
        const py = (1 - e) * (1 - e) * from.y + 2 * (1 - e) * e * cy + e * e * y;
        await page.mouse.move(px, py);
        this.pos = { x: px, y: py };
        await wait(18);
        await rec.capture(page, Math.max(26, duration / steps));
      }
    },

    async moveToElement(selector, text, exact = false) {
      const c = await centerOf(page, selector, text, exact);
      const jitterX = (rng() - 0.5) * Math.min(18, c.w * 0.18);
      const jitterY = (rng() - 0.5) * Math.min(10, c.h * 0.18);
      await this.moveTo(c.x + jitterX, c.y + jitterY);
      return c;
    },

    async click(selector, text, exact = false) {
      await this.moveToElement(selector, text, exact);
      await wait(rand(110, 230));
      rec.hold(140);
      await page.mouse.down();
      await wait(55);
      await rec.capture(page, 90);
      await page.mouse.up();
      await wait(110);
      await rec.capture(page, 150);
    },

    async clickPoint(x, y) {
      await this.moveTo(x, y);
      await wait(rand(110, 220));
      rec.hold(140);
      await page.mouse.down();
      await wait(55);
      await rec.capture(page, 90);
      await page.mouse.up();
      await wait(110);
      await rec.capture(page, 150);
    },

    async type(text) {
      for (const ch of text) {
        await page.keyboard.type(ch);
        await wait(rand(28, 58));
        await rec.capture(page, rand(85, 165));
        if (ch === ' ' && rng() < 0.5) rec.hold(rand(80, 180));
      }
    },

    async press(key, afterMs = 220) {
      await page.keyboard.press(key);
      await wait(60);
      await rec.capture(page, afterMs);
    },

    async selectAllAndType(text) {
      await page.keyboard.down('Control');
      await page.keyboard.press('a');
      await page.keyboard.up('Control');
      await wait(80);
      await this.type(text);
    },

    async clearInput() {
      await page.keyboard.down('Control');
      await page.keyboard.press('a');
      await page.keyboard.up('Control');
      await wait(60);
      await page.keyboard.press('Backspace');
      await wait(80);
      await rec.capture(page, 260);
    },

    async scrollWindow(to, duration = 1500) {
      const from = await page.evaluate(() => window.scrollY);
      if (Math.abs(to - from) < 4) {
        rec.hold(duration);
        return;
      }
      const steps = Math.max(10, Math.round(duration / 42));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        await page.evaluate(y => window.scrollTo(0, y), from + (to - from) * e);
        await wait(24);
        await rec.capture(page, duration / steps);
      }
    },

    async scrollElement(selector, to, duration = 1300) {
      // Tables scroll inside their overflow wrapper, not the table itself.
      const from = await page.evaluate(sel => {
        const el = document.querySelector(sel);
        const target = el && el.tagName === 'TABLE' ? el.parentElement : el;
        return target ? target.scrollTop : 0;
      }, selector);
      const steps = Math.max(8, Math.round(duration / 45));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        await page.evaluate(({ sel, y }) => {
          const el = document.querySelector(sel);
          const target = el && el.tagName === 'TABLE' ? el.parentElement : el;
          if (target) target.scrollTop = y;
        }, { sel: selector, y: from + (to - from) * e });
        await wait(24);
        await rec.capture(page, duration / steps);
      }
    },
  };
  return human;
}

// ---------------------------------------------------------------------------
// Session setup
// ---------------------------------------------------------------------------
async function quickExplore(page) {
  await page.waitForSelector('input[placeholder*="microsoft"]', { timeout: 30000 });
  const input = await page.$('input[placeholder*="microsoft"]');
  await input.type('acme-org', { delay: 8 });
  await page.keyboard.press('Enter');
  await wait(180);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim().toUpperCase() === 'EXPLORE');
    if (!btn) throw new Error('EXPLORE missing');
    btn.click();
  });
  await page.waitForFunction(() => location.pathname === '/overview', { timeout: 30000 });
  await wait(1700);
}

async function navTo(page, label) {
  await page.evaluate(text => {
    const link = [...document.querySelectorAll('a')].find(a => a.textContent.trim().toLowerCase() === text.toLowerCase());
    if (!link) throw new Error(`nav link missing: ${text}`);
    link.click();
  }, label);
  await wait(900);
}

async function newSession(route, cursor) {
  const browser = await launchHorizonBrowser();
  const page = await browser.newPage();
  await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });
  await installDemoMocks(page, PORT, { latencyMs: 90 });
  await page.evaluateOnNewDocument(CURSOR_OVERLAY);
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await quickExplore(page);

  if (route === '/network') {
    await navTo(page, 'Network');
    // Let the force simulation finish before capturing; software rasterizers
    // cannot keep up with D3's settling animation.
    await wait(8500);
  } else if (route !== '/overview') {
    const label = route.slice(1).replace(/^./, c => c.toUpperCase());
    await navTo(page, label);
    await wait(500);
  }

  await page.mouse.move(cursor.x, cursor.y);
  await wait(150);
  return { browser, page };
}

// ---------------------------------------------------------------------------
// Chapters
// ---------------------------------------------------------------------------
async function largestSvgCenter(page) {
  return page.evaluate(() => {
    const svgs = [...document.querySelectorAll('svg')].map(el => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, area: r.width * r.height };
    }).filter(s => s.area > 10000).sort((a, b) => b.area - a.area);
    return svgs[0] || null;
  });
}

async function chapterHome(rec, cursor) {
  const { browser, page } = await newSession('/overview', cursor);
  // newSession already explored; go back home for the cold-open hero.
  await page.evaluate(() => {
    const logo = document.querySelector('nav span');
    if (logo) logo.click();
  });
  await wait(900);
  const human = createHuman(page, rec);
  await human.setPosition(cursor.x, cursor.y);

  await rec.capture(page, 1300);
  await human.moveToElement('input[placeholder*="microsoft"]');
  await human.click('input[placeholder*="microsoft"]');
  await human.type('acme-org');
  await wait(260);
  rec.hold(260);
  await human.press('Enter', 520);
  await human.click('button', 'EXPLORE', true);
  await wait(220);
  await rec.capture(page, 620); // loading state with progress copy
  await page.waitForFunction(() => location.pathname === '/overview', { timeout: 30000 });
  await wait(1900);
  await rec.capture(page, 1900); // overview charts settle

  const impactChart = await page.evaluate(() => {
    const el = document.querySelector('.recharts-responsive-container');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (impactChart) {
    await human.moveTo(impactChart.x, impactChart.y);
    rec.hold(900);
  }
  await human.scrollWindow(560, 1700);
  rec.hold(1300);
  await human.scrollWindow(0, 1500);
  rec.hold(900);

  cursor.x = human.pos.x;
  cursor.y = human.pos.y;
  await browser.close();
}

async function chapterRepositories(rec, cursor) {
  const { browser, page } = await newSession('/overview', cursor);
  const human = createHuman(page, rec);
  await human.setPosition(cursor.x, cursor.y);

  await rec.capture(page, 450);
  await human.click('a', 'Repositories', true);
  await wait(900);
  await rec.capture(page, 1100);

  await human.click('input[placeholder*="Filter by repository"]');
  await human.type('core');
  rec.hold(950);
  await human.selectAllAndType('data');
  rec.hold(950);
  await human.clearInput();
  rec.hold(450);

  await human.click('th', 'Stars');
  rec.hold(850);
  await human.click('th', 'Stars');
  rec.hold(850);

  await human.click('button', 'Thriving', true);
  rec.hold(1000);
  await human.click('button', 'All', true);
  rec.hold(500);

  const tableSelector = 'table';
  await human.scrollElement(tableSelector, 420, 1400);
  rec.hold(850);
  await human.scrollElement(tableSelector, 0, 1200);
  rec.hold(700);

  cursor.x = human.pos.x;
  cursor.y = human.pos.y;
  await browser.close();
}

async function chapterContributors(rec, cursor) {
  const { browser, page } = await newSession('/repositories', cursor);
  const human = createHuman(page, rec);
  await human.setPosition(cursor.x, cursor.y);

  await rec.capture(page, 450);
  await human.click('a', 'Contributors', true);
  await wait(1000);
  await rec.capture(page, 1200);

  await human.click('input[placeholder*="Search by username"]');
  await human.type('alice');
  rec.hold(950);
  await human.clearInput();
  rec.hold(450);

  await human.scrollWindow(480, 1500);
  rec.hold(1000);
  await human.scrollWindow(0, 1400);
  rec.hold(600);

  const profile = await page.evaluate(() => {
    const link = [...document.querySelectorAll('a[title="View contributor profile"]')]
      .find(a => a.textContent.toLowerCase().includes('alice'));
    if (!link) return null;
    const r = link.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (!profile) throw new Error('alice profile link missing');
  await human.clickPoint(profile.x, profile.y);
  await wait(2400);
  await rec.capture(page, 1700);

  await human.scrollWindow(520, 1500);
  rec.hold(1100);
  await human.scrollWindow(0, 1400);
  rec.hold(500);

  await human.click('button', 'Back to Contributor Intelligence');
  await wait(1000);
  await rec.capture(page, 1000);

  cursor.x = human.pos.x;
  cursor.y = human.pos.y;
  await browser.close();
}

async function chapterNetwork(rec, cursor) {
  const { browser, page } = await newSession('/network', cursor);
  const human = createHuman(page, rec);
  await human.setPosition(cursor.x, cursor.y);

  await rec.capture(page, 1500);

  // Hover two nodes to reveal the relationship tooltip and edge highlighting.
  const nodes = await page.evaluate(() => {
    return [...document.querySelectorAll('svg g[cursor="pointer"]')].slice(0, 14).map(g => {
      const r = g.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }).filter(p => p.w > 0 && p.h > 0);
  });
  if (nodes.length) {
    const first = nodes[Math.floor(nodes.length * 0.35)];
    await human.moveTo(first.x, first.y);
    await wait(500);
    await rec.capture(page, 1100);
    const second = nodes[Math.floor(nodes.length * 0.7)];
    await human.moveTo(second.x, second.y);
    await wait(450);
    await rec.capture(page, 950);
  }

  await human.click('button', 'Contributors', true);
  rec.hold(850);
  await human.click('button', 'Contributors', true);
  rec.hold(650);
  await human.click('button', 'Repositories', true);
  rec.hold(750);
  await human.click('button', 'Repositories', true);
  rec.hold(550);

  // Zoom the graph with the wheel, then return to the default scale.
  const svg = await largestSvgCenter(page);
  if (svg) await human.moveTo(svg.x, svg.y);
  await page.mouse.wheel({ deltaY: -360 });
  await wait(650);
  await page.waitForFunction(() => {
    const svg = [...document.querySelectorAll('svg')].find(s => s.clientWidth > 500);
    const g = svg && svg.querySelector(':scope > g');
    return g && (g.getAttribute('transform') || '').includes('scale');
  }, { timeout: 6000 });
  await rec.capture(page, 950);
  await page.mouse.wheel({ deltaY: 360 });
  await wait(650);
  await rec.capture(page, 1000);

  cursor.x = human.pos.x;
  cursor.y = human.pos.y;
  await browser.close();
}

async function chapterAnalytics(rec, cursor) {
  const { browser, page } = await newSession('/analytics', cursor);
  const human = createHuman(page, rec);
  await human.setPosition(cursor.x, cursor.y);

  await rec.capture(page, 1100);
  await human.click('button', 'Load Issue and PR History');
  await wait(2600);
  await page.waitForFunction(
    () => !!document.querySelector('.recharts-responsive-container'),
    { timeout: 15000 }
  );
  await rec.capture(page, 1700);

  // Sweep across the area chart to surface Recharts tooltips.
  const chart = await page.evaluate(() => {
    const el = document.querySelector('.recharts-responsive-container') || document.querySelector('.recharts-wrapper');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  if (chart && chart.width > 0) {
    const y = chart.top + chart.height * 0.45;
    await human.moveTo(chart.left + chart.width * 0.32, y);
    await wait(420);
    await rec.capture(page, 700);
    await human.moveTo(chart.left + chart.width * 0.58, y - 30);
    await wait(380);
    await rec.capture(page, 700);
    await human.moveTo(chart.left + chart.width * 0.8, y + 10);
    await wait(380);
    await rec.capture(page, 750);
  }

  await human.click('button', 'Weekly', true);
  rec.hold(1050);
  await human.click('button', 'Monthly', true);
  rec.hold(750);

  await human.scrollWindow(820, 1600);
  rec.hold(1000);
  await human.click('button', 'Collect Advanced Metrics');
  await wait(2700);
  await page.waitForFunction(
    () => /Based on [1-9]\d* merged pull requests/.test(document.body.innerText),
    { timeout: 15000 }
  );
  await rec.capture(page, 1800);
  rec.hold(900);

  cursor.x = human.pos.x;
  cursor.y = human.pos.y;
  await browser.close();
}

async function chapterGovernance(rec, cursor) {
  const { browser, page } = await newSession('/governance', cursor);
  const human = createHuman(page, rec);
  await human.setPosition(cursor.x, cursor.y);

  await rec.capture(page, 1000);
  await human.click('button', 'Run Audit');
  await wait(2600);
  await page.waitForFunction(
    () => /DEAD ISSUES/.test(document.body.innerText) && /\d+ DAYS/.test(document.body.innerText),
    { timeout: 15000 }
  );
  await rec.capture(page, 1700);

  await human.click('button', 'Zombie PRs');
  rec.hold(1000);
  await human.click('button', 'No License');
  rec.hold(1000);
  await human.click('button', 'Stale Issues Ratio');
  rec.hold(1000);
  await human.click('button', 'Dead Issues');
  rec.hold(600);

  await human.click('input[placeholder*="Search by repository"]');
  await human.type('core');
  rec.hold(950);
  await human.clearInput();
  rec.hold(650);

  cursor.x = human.pos.x;
  cursor.y = human.pos.y;
  await browser.close();
}

async function chapterTheme(rec, cursor) {
  const { browser, page } = await newSession('/governance', cursor);
  const human = createHuman(page, rec);
  await human.setPosition(cursor.x, cursor.y);

  await rec.capture(page, 550);
  await human.click('button[title="Switch to light theme"]');
  await wait(900);
  await page.waitForFunction(
    () => document.documentElement.getAttribute('data-theme') === 'light',
    { timeout: 6000 }
  );
  await rec.capture(page, 1300);

  await human.click('a', 'Overview', true);
  await wait(1200);
  await rec.capture(page, 1500);

  await human.scrollWindow(540, 1700);
  rec.hold(1300);
  await human.scrollWindow(0, 1500);
  rec.hold(1600);

  cursor.x = human.pos.x;
  cursor.y = human.pos.y;
  await browser.close();
}

// ---------------------------------------------------------------------------
// Encode
// ---------------------------------------------------------------------------
function ffmpegPath() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  return execSync('python3 -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"')
    .toString().trim();
}

async function encode(frames, outFile) {
  const ffmpeg = ffmpegPath();
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const args = [
    '-y', '-loglevel', 'error',
    '-framerate', String(FPS),
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-i', 'pipe:0',
    '-an',
    '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709',
    '-c:v', 'libx264',
    '-preset', 'slow',
    '-crf', String(CRF),
    '-pix_fmt', 'yuv420p',
    '-color_range', 'tv',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-profile:v', 'high',
    '-movflags', '+faststart',
    outFile,
  ];
  const proc = spawn(ffmpeg, args, { stdio: ['pipe', 'inherit', 'inherit'] });
  let outputFrames = 0;
  // Cumulative rounding keeps the encoded timeline faithful to the recorded
  // durations instead of accumulating per-frame rounding drift.
  let timeline = 0;
  for (const frame of frames) {
    const start = Math.round(timeline);
    timeline += (frame.duration / 1000) * FPS;
    const count = Math.max(1, Math.round(timeline) - start);
    const buf = fs.readFileSync(frame.file);
    for (let i = 0; i < count; i++) {
      outputFrames++;
      if (!proc.stdin.write(buf)) await once(proc.stdin, 'drain');
    }
  }
  proc.stdin.end();
  const [code] = await once(proc, 'close');
  if (code !== 0) throw new Error(`ffmpeg exited with code ${code}`);
  return outputFrames;
}

// ---------------------------------------------------------------------------
const CHAPTERS = [
  ['home', 'home + overview', chapterHome],
  ['repositories', 'repositories', chapterRepositories],
  ['contributors', 'contributors + profile', chapterContributors],
  ['network', 'network', chapterNetwork],
  ['analytics', 'analytics', chapterAnalytics],
  ['governance', 'governance', chapterGovernance],
  ['theme', 'paper theme + overview', chapterTheme],
];

(async () => {
  const rec = new FrameRecorder(FRAME_DIR);
  const cursor = { x: 90, y: 150 };
  const only = (process.env.ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
  const selected = CHAPTERS.filter(([name]) => !only.length || only.includes(name));

  for (let i = 0; i < selected.length; i++) {
    const [, label] = selected[i];
    console.log(`chapter ${i + 1}/${selected.length}: ${label}`);
    await selected[i][2](rec, cursor);
  }

  const durationSec = rec.frames.reduce((s, f) => s + f.duration, 0) / 1000;
  console.log(`captured ${rec.frames.length} key frames -> ${durationSec.toFixed(1)}s at ${FPS}fps`);
  if (process.env.NO_ENCODE === '1') {
    fs.writeFileSync(path.join(FRAME_DIR, 'frames.json'), JSON.stringify(rec.frames));
    console.log('skipped encode (NO_ENCODE=1)');
    return;
  }
  const outputFrames = await encode(rec.frames, OUT);
  const mb = fs.statSync(OUT).size / 1048576;
  console.log(`wrote ${OUT} (${mb.toFixed(2)} MB, ${outputFrames} video frames)`);
})().catch(error => {
  console.error('FATAL', error);
  process.exit(1);
});
