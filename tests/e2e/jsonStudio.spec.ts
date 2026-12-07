import { test, expect } from '@playwright/test';

test.describe('JSON Kit E2E Workflows', () => {
  test('loads IDE shell offline with zero external network requests and discards tabs on refresh', async ({
    page,
  }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:4173') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('/');
    await expect(page).toHaveTitle('JSON Kit — Your Essential JSON Toolkit');
    await expect(page.getByText('JSON Kit').first()).toBeVisible();
    await expect(page.getByText('Temporary Memory Only')).toBeVisible();
    await expect(page.getByText('Local-only • Ephemeral Memory')).toBeVisible();

    // Create a second temporary tab
    const initialCount = await page.getByRole('tab').count();
    await page.getByRole('button', { name: 'New Tab' }).click();
    await expect(page.getByRole('tab')).toHaveCount(initialCount + 1);

    // Navigate through modules
    await page.getByRole('button', { name: 'Explorer' }).click();
    await expect(page.getByText('Tree View')).toBeVisible();

    await page.getByRole('button', { name: 'JSONPath Explorer' }).click();
    await expect(page.getByText('JSONPath Explorer')).toBeVisible();

    await page.getByRole('button', { name: 'Schema Validator' }).click();
    await expect(page.getByText('Draft 2020-12 (Ajv)')).toBeVisible();

    await page.getByRole('button', { name: 'Converters' }).click();
    await expect(page.getByText('JSON Converter')).toBeVisible();

    await page.getByRole('button', { name: 'Code Generator' }).click();
    await expect(page.getByText('Code Generator')).toBeVisible();

    await page.getByRole('button', { name: 'Mock Data' }).click();
    await expect(page.getByText('Synthetic Data Only')).toBeVisible();

    await page.getByRole('button', { name: 'API Inspector' }).click();
    await expect(page.getByText('API Response Inspector')).toBeVisible();

    // Refresh browser -> temporary tabs MUST NOT be restored
    await page.reload();
    await expect(page.getByRole('tab')).toHaveCount(initialCount);

    // Zero external requests made
    expect(externalRequests).toEqual([]);
  });
});
