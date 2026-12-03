// Renders public/og-image.png: the 1200x630 social card in the Horizon
// folder-papers scheme. Left column = brand (logo, wordmark, headline with an
// azure→sand gradient line, feature chips); right panel = a live screenshot of
// the Horizon-themed app (chrome hidden), captured with the same headless
// Chromium harness as the demo recorder.
//
// Usage: node scripts/render-og.cjs [outFile]
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { launchHorizonBrowser, mockGithubApi } = require('./lib-browser.cjs');

const OUT = process.argv[2] || path.resolve(__dirname, '..', 'public', 'og-image.png');
const REPO = path.resolve(__dirname, '..');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const PORT = Number(new URL(BASE).port || 5173);
const wait = ms => new Promise(r => setTimeout(r, ms));

const FONT_CSS = [
  '@fontsource-variable/space-grotesk/index.css',
  '@fontsource/ibm-plex-mono/latin-400.css',
  '@fontsource/ibm-plex-mono/latin-500.css',
  '@fontsource/ibm-plex-mono/latin-600.css',
].map(rel => `file://${path.join(REPO, 'node_modules', rel)}`).join('\n');

const LOGO = fs.readFileSync(path.join(REPO, 'public/repo-explorer-logo.svg'), 'utf8');

const ICONS = {
  network: '<circle cx="5" cy="6" r="2.2"/><circle cx="12" cy="4.6" r="2.2"/><circle cx="10.5" cy="11.5" r="2.2"/><path d="M6.6 7.2l3.4 3.1M7 5.6l3-.7M6.2 7.6l3.2 3"/>',
  shield: '<path d="M8 2.2l5 2v3.4c0 3-2 5.4-5 6.2-3-.8-5-3.2-5-6.2V4.2z"/><path d="M6 8l1.5 1.5L10.5 6.5"/>',
  pulse: '<path d="M2.5 8.5h2.6l1.6-4 2.4 7 1.6-3h2.8"/>',
  users: '<circle cx="6.4" cy="5.6" r="2.3"/><path d="M2.4 13c.5-2.6 2.1-3.9 4-3.9s3.5 1.3 4 3.9"/><circle cx="11" cy="6.4" r="1.8"/><path d="M10.6 9.6c1.7.1 2.9 1.2 3.3 3"/>',
};

function cardHtml(appShotDataUri) {
  return `<!doctype html>
<html><head><meta charset="utf-8">
${FONT_CSS.split('\n').map(l => `<link rel="stylesheet" href="${l}">`).join('\n')}
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  body {
    position: relative;
    background: linear-gradient(180deg,
      #0A0D14 0%, #0A0D14 40%, #0C2A55 68%, #0C3A78 88%, #12457F 100%);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    color: #F6F1E4;
  }
  .grain {
    position: absolute; inset: 0; pointer-events: none; z-index: 3;
    background-image: radial-gradient(circle at 1px 1px, rgba(10,13,20,.5) 0.6px, transparent 0.9px);
    background-size: 3px 3px; opacity: .12; mix-blend-mode: multiply;
  }
  .glow {
    position: absolute; left: 46%; top: 30%; width: 640px; height: 420px;
    background: radial-gradient(closest-side, rgba(47,143,216,.28), transparent 70%);
    filter: blur(10px);
  }
  .left { position: absolute; left: 64px; top: 58px; width: 500px; }
  .brand { display: flex; align-items: center; gap: 16px; }
  .brand svg { width: 62px; height: 62px; border-radius: 15px; }
  .wordmark { font-family: 'Space Grotesk Variable', 'Space Grotesk', sans-serif; font-size: 40px; font-weight: 700; letter-spacing: -0.02em; }
  .wordmark .e { color: #EFC794; }
  .pill {
    margin-top: 22px; display: inline-flex; align-items: center; gap: 8px;
    padding: 6px 14px; border-radius: 999px;
    border: 1px solid rgba(239,199,148,.45); background: rgba(239,199,148,.1);
    font-family: 'IBM Plex Mono', monospace; font-size: 12px; font-weight: 500;
    letter-spacing: .12em; text-transform: uppercase; color: #EFC794;
  }
  .pill i { width: 7px; height: 7px; border-radius: 50%; background: #34C77B; }
  h1 {
    margin-top: 20px; font-family: 'Space Grotesk Variable', 'Space Grotesk', sans-serif;
    font-size: 45px; font-weight: 700; line-height: 1.12; letter-spacing: -0.02em;
  }
  h1 .grad {
    background: linear-gradient(90deg, #2F8FD8 0%, #7FB8E4 45%, #EFC794 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .desc { margin-top: 16px; max-width: 470px; font-size: 15px; line-height: 1.6; color: rgba(246,241,228,.76); }
  .chips { margin-top: 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; max-width: 470px; }
  .chip {
    display: flex; align-items: center; gap: 10px; padding: 10px 12px;
    background: rgba(15,22,38,.82); border: 1px solid #24334E; border-radius: 12px;
    font-size: 13px; font-weight: 600; color: #E8E2D4;
  }
  .chip .tile { flex: 0 0 30px; width: 30px; height: 30px; border-radius: 8px; display: flex; align-items: center; justify-content: center; }
  .chip svg { width: 17px; height: 17px; fill: none; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .frame {
    position: absolute; right: 60px; top: 56px; width: 540px; height: 518px;
    border-radius: 18px; overflow: hidden;
    border: 1px solid rgba(246,241,228,.16);
    box-shadow: 0 34px 80px rgba(4,6,10,.6);
  }
  .frame img { width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block; }
  .foot {
    position: absolute; left: 64px; bottom: 26px;
    font-family: 'IBM Plex Mono', monospace; font-size: 11px; font-weight: 500;
    letter-spacing: .2em; text-transform: uppercase; color: rgba(246,241,228,.5);
  }
</style></head>
<body>
  <div class="glow"></div>
  <div class="left">
    <div class="brand">
      ${LOGO}
      <div class="wordmark">Repo<span class="e">E</span>xplorer</div>
    </div>
    <div class="pill"><i></i>Browser-native · zero backend</div>
    <h1>GitHub Organization<br>Analytics &amp;<br><span class="grad">Repository Insights</span></h1>
    <div class="desc">Explore contributor networks, repository health scores, activity velocity, and governance risks across your GitHub organizations — entirely in the browser.</div>
    <div class="chips">
      <div class="chip"><span class="tile" style="background:rgba(47,143,216,.16)"><svg viewBox="0 0 16 16" style="stroke:#2F8FD8">${ICONS.network}</svg></span>Contributor Network</div>
      <div class="chip"><span class="tile" style="background:rgba(52,199,123,.14)"><svg viewBox="0 0 16 16" style="stroke:#34C77B">${ICONS.shield}</svg></span>Governance &amp; Health</div>
      <div class="chip"><span class="tile" style="background:rgba(232,163,60,.14)"><svg viewBox="0 0 16 16" style="stroke:#E8A33C">${ICONS.pulse}</svg></span>Activity Velocity</div>
      <div class="chip"><span class="tile" style="background:rgba(139,124,246,.16)"><svg viewBox="0 0 16 16" style="stroke:#8B7CF6">${ICONS.users}</svg></span>Bus Factor Risk</div>
    </div>
  </div>
  <div class="frame"><img src="${appShotDataUri}" alt=""></div>
  <div class="foot">Horizon · liquid · 4 stops · 180°</div>
  <div class="grain"></div>
</body></html>`;
}

(async () => {
  const browser = await launchHorizonBrowser();

  // 1. Live app screenshot for the right panel (chrome hidden for a clean block)
  const app = await browser.newPage();
  await app.setViewport({ width: 780, height: 720, deviceScaleFactor: 1 });
  await mockGithubApi(app, PORT);
  await app.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await app.waitForSelector('input[placeholder*="microsoft"]', { timeout: 30000 });
  const input = await app.$('input[placeholder*="microsoft"]');
  await input.type('acme-org', { delay: 50 });
  await app.keyboard.press('Enter');
  await wait(300);
  await app.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim().toUpperCase() === 'EXPLORE').click());
  await app.waitForFunction(() => location.pathname === '/overview', { timeout: 30000 });
  await app.addStyleTag({ content: '.app-navbar,.site-footer{display:none!important}' });
  await wait(2200);
  const shot = await app.screenshot({ type: 'png' });
  await app.close();

  // 2. Compose the OG card around it
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
  const file = path.join(os.tmpdir(), 'og-card.html');
  fs.writeFileSync(file, cardHtml(`data:image/png;base64,${shot.toString('base64')}`));
  await page.goto(`file://${file}`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await wait(400);
  await page.screenshot({ path: OUT });
  await browser.close();

  console.log('wrote', OUT, `${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });