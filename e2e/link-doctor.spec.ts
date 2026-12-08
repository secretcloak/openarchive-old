import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { Client } from 'pg';

const dbUrl = process.env.DATABASE_URL ?? 'postgres://openarchive:openarchive@localhost:5432/openarchive';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const SHA = 'f'.repeat(64);
const GONE = 'https://gone-journal.invalid/articles/2019/water-levels';

async function sql(text: string, params: unknown[] = []) {
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    return await client.query(text, params);
  } finally {
    await client.end();
  }
}

test.describe('Link Doctor (FR-24)', () => {
  test.beforeAll(async () => {
    // A site that no longer exists, but which the archive kept a copy of
    await sql(`INSERT INTO resources (sha256, mime, size_bytes, storage_path, refcount) VALUES ($1, 'text/html', 1, 'x', 1) ON CONFLICT DO NOTHING`, [SHA]);
    await sql(`INSERT INTO snapshots (url, url_key, host, final_url, http_status, title, html_sha256, captured_at)
      VALUES ($1, 'gone-journal.invalid/articles/2019/water-levels', 'gone-journal.invalid', $1, 200, 'Water levels', $2, '2021-04-02T09:30:00Z')`, [GONE, SHA]);
    await sql(`DELETE FROM rate_limits WHERE key LIKE 'links:%'`);
  });

  test.afterAll(async () => {
    await sql(`DELETE FROM snapshots WHERE host = 'gone-journal.invalid'`);
  });

  test('finds the broken link in a reference list and offers its archived copy', async ({ page }) => {
    await page.goto('/link-doctor');
    await expect(page.getByRole('heading', { level: 1, name: 'Find broken links before your readers do' })).toBeVisible();
    let results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);

    const box = page.getByLabel('Links or text with links');
    await box.fill(`Lee, A. (2019). Water levels in the delta. ${GONE}.\nNotes: http://localhost/admin and ${GONE} again.`);
    await expect(page.getByText('2 links found.')).toBeVisible();
    await page.getByLabel(/Find copies closest to/).fill('2021-01-01');
    await page.getByRole('button', { name: 'Check links' }).click();

    await expect(page.getByRole('heading', { name: 'Results for 2 links' })).toBeVisible({ timeout: 30_000 });
    const gone = page.getByRole('row', { name: new RegExp(GONE.replace(/[./]/g, '\\$&')) });
    await expect(gone.getByText('Broken')).toBeVisible();
    await expect(gone.getByRole('link', { name: /2 April 2021/ })).toHaveAttribute('href', /^\/archive\/20210402093000\//);
    await expect(page.getByRole('row', { name: /localhost/ }).getByText('Not checkable')).toBeVisible();
    await expect(page.getByText(/1 broken or not responding, 1 of them with an archived copy/)).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV' }).click();
    expect((await download).suggestedFilename()).toMatch(/^link-doctor-\d{4}-\d{2}-\d{2}\.csv$/);

    results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
