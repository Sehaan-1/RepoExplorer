import { test, expect } from '@playwright/test'

const MOCK_ORG = {
  login: 'acme-org',
  name: 'Acme Organization',
  avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4',
  html_url: 'https://github.com/acme-org',
  public_repos: 2,
}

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
]

const MOCK_CONTRIBUTORS = [
  { login: 'alice', avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4', contributions: 50 },
  { login: 'bob', avatar_url: 'https://avatars.githubusercontent.com/u/3?v=4', contributions: 30 },
  { login: 'carol', avatar_url: 'https://avatars.githubusercontent.com/u/4?v=4', contributions: 20 },
]

test.describe('RepoExplorer E2E (mocked GitHub API)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://api.github.com/**', async route => {
      const url = route.request().url()
      if (url.endsWith('/orgs/acme-org')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_ORG) })
      }
      if (url.includes('/orgs/acme-org/repos')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_REPOS) })
      }
      if (url.includes('/contributors')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_CONTRIBUTORS) })
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) })
    })
  })

  test('loads org, searches/sorts virtualized table, opens D3 network graph, and toggles theme', async ({ page }) => {
    await page.goto('/')

    const input = page.getByPlaceholder(/vercel, facebook|Add another org/i)
    await input.fill('acme-org')
    await input.press('Enter')

    await page.getByRole('button', { name: /Explore/i }).click()
    await expect(page).toHaveURL(/\/overview/)

    // Navigate to virtualized Repositories table
    await page.getByRole('link', { name: /Repositories/i }).first().click()
    await expect(page).toHaveURL(/\/repositories/)
    await expect(page.getByText('core-engine')).toBeVisible()

    // Search in virtualized table
    await page.getByPlaceholder(/Filter by repository name/i).fill('web-dashboard')
    await expect(page.getByText('web-dashboard')).toBeVisible()
    await expect(page.getByText('core-engine')).not.toBeVisible()

    // Navigate to D3 Network graph
    await page.getByRole('link', { name: /Network/i }).first().click()
    await expect(page).toHaveURL(/\/network/)
    await expect(page.getByRole('img', { name: /contributor and repository network graph/i })).toBeVisible()

    // Toggle dark/light mode on /components
    await page.goto('/components')
    const themeBtn = page.getByRole('navigation').getByRole('button', { name: /Switch to light theme/i })
    await themeBtn.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  })
})
