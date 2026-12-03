// Shared headless-Chromium setup for the demo recorder and screenshot harness.
//
// The sandbox has no Playwright/Puppeteer browser download available, so we
// use @sparticuz/chromium, which vendors a chrome-headless-shell binary plus
// the AL2023 system libraries and fonts inside its npm tarball. On non-Amazon
// Linux the package skips wiring those up, so we do it manually here.
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const ChromiumPkg = require('@sparticuz/chromium');
const Chromium = ChromiumPkg.default ?? ChromiumPkg;
const { inflate, setupLambdaEnvironment } = ChromiumPkg;
const puppeteer = require('puppeteer-core');

async function launchHorizonBrowser() {
  const execPath = await Chromium.executablePath();
  const binDir = join(__dirname, '..', 'node_modules', '@sparticuz', 'chromium', 'bin');
  await inflate(join(binDir, 'al2023.tar.br'));
  setupLambdaEnvironment(join(tmpdir(), 'al2023', 'lib'));
  return puppeteer.launch({
    executablePath: execPath,
    args: Chromium.args,
    headless: 'shell',
  });
}

// Mocked GitHub fixtures, mirroring e2e/repoexplorer.spec.js so the demo and
// screenshots never touch live credentials or the network.
const MOCK_ORG = {
  login: 'acme-org',
  name: 'Acme Organization',
  avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
  html_url: 'https://github.com/acme-org',
  public_repos: 2,
};

const MOCK_REPOS = [
  {
    id: 101,
    name: 'core-engine',
    full_name: 'acme-org/core-engine',
    html_url: 'https://github.com/acme-org/core-engine',
    description: 'Core analytics engine',
    stargazers_count: 340,
    forks_count: 42,
    open_issues_count: 5,
    language: 'TypeScript',
    pushed_at: new Date().toISOString(),
    created_at: '2024-01-15T00:00:00Z',
  },
  {
    id: 102,
    name: 'web-dashboard',
    full_name: 'acme-org/web-dashboard',
    html_url: 'https://github.com/acme-org/web-dashboard',
    description: 'Frontend dashboard',
    stargazers_count: 120,
    forks_count: 18,
    open_issues_count: 2,
    language: 'JavaScript',
    pushed_at: new Date().toISOString(),
    created_at: '2025-03-10T00:00:00Z',
  },
];

const MOCK_CONTRIBUTORS = [
  { login: 'alice', avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4', contributions: 50 },
  { login: 'bob', avatar_url: 'https://avatars.githubusercontent.com/u/3?v=4', contributions: 30 },
  { login: 'carol', avatar_url: 'https://avatars.githubusercontent.com/u/4?v=4', contributions: 20 },
];

const MOCK_AVATAR =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">' +
  '<rect width="64" height="64" fill="#0C3A78"/>' +
  '<circle cx="32" cy="26" r="11" fill="#EFC794"/>' +
  '<path d="M10 60c4-13 15-17 22-17s18 4 22 17z" fill="#2F8FD8"/></svg>';

const LOCAL_ORIGINS = ['http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:4173'];

async function mockGithubApi(page, port = 5173) {
  LOCAL_ORIGINS[2] = `http://127.0.0.1:${port}`;
  LOCAL_ORIGINS[3] = `http://localhost:${port}`;
  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = req.url();
    if (url.startsWith('https://api.github.com')) {
      let body = '[]';
      if (url.endsWith('/orgs/acme-org')) body = JSON.stringify(MOCK_ORG);
      else if (url.includes('/orgs/acme-org/repos')) body = JSON.stringify(MOCK_REPOS);
      else if (url.includes('/contributors')) body = JSON.stringify(MOCK_CONTRIBUTORS);
      else if (url.includes('/rate_limit')) {
        body = JSON.stringify({
          resources: { core: { limit: 5000, remaining: 4999, reset: Math.floor(Date.now() / 1000) + 3600 } },
          rate: { limit: 5000, remaining: 4999, reset: Math.floor(Date.now() / 1000) + 3600 },
        });
      }
      req.respond({
        status: 200,
        contentType: 'application/json',
        body,
        headers: {
          'x-ratelimit-limit': '5000',
          'x-ratelimit-remaining': '4999',
          'x-ratelimit-used': '1',
          'x-ratelimit-resource': 'core',
          'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600),
        },
      }).catch(() => {});
      return;
    }
    if (url.startsWith('https://avatars.githubusercontent.com')) {
      req.respond({ status: 200, contentType: 'image/svg+xml', body: MOCK_AVATAR }).catch(() => {});
      return;
    }
    if (LOCAL_ORIGINS.some(origin => url.startsWith(origin)) || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('ws:')) {
      req.continue().catch(() => {});
      return;
    }
    req.abort().catch(() => {});
  });
}

module.exports = { launchHorizonBrowser, mockGithubApi };