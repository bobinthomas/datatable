import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

/**
 * Visual regression fingerprints (roadmap item 46) for the surfaces that the
 * phone and accessibility work changed: the desktop grid and filter bar, the
 * phone card list and an open phone action sheet.
 *
 * Baselines are per machine: fonts and rendering differ between operating
 * systems. Keep this set small and regenerate deliberately with
 * `npx playwright test e2e/visual.spec.ts --update-snapshots`.
 */

const SMOKE = path.resolve('e2e/fixtures/smoke.csv');

async function importSmoke(page: Page) {
  await page.goto('/');
  // On a phone the toolbar is a sheet, so open it before reaching Import.
  const actions = page.getByRole('button', { name: 'Actions' });
  if (await actions.isVisible()) await actions.click();
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import file' });
  await dialog.locator('input[type="file"]').setInputFiles(SMOKE);
  await dialog.getByRole('button', { name: 'Create table' }).click();
  const closeSheet = page.getByRole('button', { name: 'Close table actions' });
  if ((await closeSheet.count()) > 0) await closeSheet.last().click();
  await expect(
    page.getByRole('heading', { name: 'smoke', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('5 rows · 4 columns imported from CSV'),
  ).toBeVisible();
}

test.describe('visual regression', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('desktop grid and toolbar', async ({ page }) => {
    await importSmoke(page);
    // The caret, hover and any live-region text must not affect the pixels.
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot('desktop-grid.png', {
      caret: 'hide',
      maxDiffPixels: 20,
    });
  });

  test('filter bar with an active search', async ({ page }) => {
    await importSmoke(page);
    await page.getByLabel('Global search').fill('Alpha');
    await expect(page.getByText('Search: Alpha')).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot('desktop-filter-bar.png', {
      caret: 'hide',
      clip: { x: 0, y: 0, width: 1440, height: 150 },
      maxDiffPixels: 20,
    });
  });
});

test.describe('visual regression on a phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test('phone card list', async ({ page }) => {
    await importSmoke(page);
    await expect(page.getByRole('button', { name: 'Actions' })).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot('phone-card-list.png', {
      caret: 'hide',
      maxDiffPixels: 20,
    });
  });

  test('phone action sheet', async ({ page }) => {
    await importSmoke(page);
    await page.getByRole('button', { name: 'Actions' }).click();
    const sheet = page.locator('div.fixed.bottom-0');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveScreenshot('phone-action-sheet.png', {
      caret: 'hide',
      maxDiffPixels: 20,
    });
  });
});
